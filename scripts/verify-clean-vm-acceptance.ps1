<#
.SYNOPSIS
  Sunborn Clean-Machine Windows 11 Acceptance Harness (Issue #21)
.DESCRIPTION
  Verifies install, launch, live local cockpit/config, in-place upgrade, and
  silent uninstall+purge from a packaged Sunborn Desktop ZIP without requiring
  Rust, Node.js, or Python toolchains.
#>

param(
    [string]$DistDir = "$PSScriptRoot\..\target\dist",
    [string]$Version = "1.0.0",
    [int]$Port = 18089,
    [switch]$StripToolchainPath = $false,
    [switch]$RequireSigned = $false,
    [string]$ReportPath = ""
)

$ErrorActionPreference = "Stop"

$ZipPath = Join-Path $DistDir "sunborn-desktop-v$Version-windows-x64.zip"
if (-not (Test-Path $ZipPath)) {
    throw "Desktop package not found: $ZipPath"
}

$RunId = [guid]::NewGuid().ToString("N").Substring(0, 8)
$StageDir = Join-Path $env:TEMP "sunborn-vm-stage-$RunId"
$TargetDir = Join-Path $env:TEMP "sunborn-vm-install-$RunId"
$SettingsPath = Join-Path $TargetDir "data\local_settings.json"
$CacheDir = Join-Path $TargetDir "data\cache"

$SavedPath = $env:PATH
$SavedSettingsEnv = $env:SUNBORN_LOCAL_SETTINGS_PATH
$SavedCacheEnv = $env:SUNBORN_LOCAL_CACHE_DIR
$GatewayProc = $null

$Report = [ordered]@{
    schema = "sunborn-clean-vm-acceptance-v1"
    timestamp_utc = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    package = (Resolve-Path $ZipPath).Path
    os_caption = (Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue).Caption
    strip_toolchain_path = [bool]$StripToolchainPath
    require_signed = [bool]$RequireSigned
    steps = [ordered]@{}
}

try {
    if ($StripToolchainPath) {
        $Filtered = ($env:PATH -split ";") | Where-Object {
            $_ -and ($_ -notmatch "cargo|rustup|nodejs|node_modules|Python")
        }
        $env:PATH = ($Filtered -join ";")
    }

    Write-Host "[1/5] Extracting $ZipPath..." -ForegroundColor Yellow
    Expand-Archive -Path $ZipPath -DestinationPath $StageDir -Force
    $Report.steps.extract = "PASS"

    $StagedExe = Join-Path $StageDir "bin\sunborn-gateway.exe"
    $Sig = Get-AuthenticodeSignature -FilePath $StagedExe
    $Report.steps.authenticode = [ordered]@{
        status = "$($Sig.Status)"
        signer = if ($Sig.SignerCertificate) { $Sig.SignerCertificate.Subject } else { $null }
    }
    if ($RequireSigned -and $Sig.Status -ne "Valid") {
        throw "Authenticode signature check failed: $($Sig.Status) ($($Sig.StatusMessage))"
    }

    Write-Host "[2/5] Running silent install to $TargetDir..." -ForegroundColor Yellow
    $InstallScript = Join-Path $StageDir "install-sunborn.ps1"
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $InstallScript -TargetDir $TargetDir -SkipBuild -Silent
    if ($LASTEXITCODE -ne 0) {
        throw "install-sunborn.ps1 failed with exit code $LASTEXITCODE"
    }
    $InstalledExe = Join-Path $TargetDir "bin\sunborn-gateway.exe"
    if (-not (Test-Path $InstalledExe)) {
        throw "Installed binary missing at $InstalledExe"
    }
    $VersionOut = (& $InstalledExe --version) -join " "
    if ($LASTEXITCODE -ne 0) {
        throw "sunborn-gateway.exe --version failed"
    }
    $Report.steps.install = [ordered]@{ status = "PASS"; version = $VersionOut.Trim() }

    Write-Host "[3/5] Launching desktop mode on 127.0.0.1:$Port..." -ForegroundColor Yellow
    $env:SUNBORN_LOCAL_SETTINGS_PATH = $SettingsPath
    $env:SUNBORN_LOCAL_CACHE_DIR = $CacheDir
    $GatewayProc = Start-Process -FilePath $InstalledExe -ArgumentList "desktop", "--no-browser", "--port", "$Port" -WindowStyle Hidden -PassThru

    $Healthy = $false
    for ($i = 0; $i -lt 30; $i++) {
        if ($GatewayProc.HasExited) {
            throw "sunborn-gateway.exe exited prematurely with code $($GatewayProc.ExitCode)"
        }
        Start-Sleep -Milliseconds 300
        try {
            $h = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 1 -ErrorAction SilentlyContinue
            if ($h.status -eq "healthy") {
                $Healthy = $true
                break
            }
        } catch {}
    }
    if (-not $Healthy) {
        throw "Gateway did not become healthy on port $Port"
    }

    $CockpitResp = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/cockpit" -UseBasicParsing -TimeoutSec 3
    if ($CockpitResp.StatusCode -ne 200) {
        throw "/cockpit returned HTTP $($CockpitResp.StatusCode)"
    }

    $CfgResp = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/v1/local/config" -Method Post -ContentType "application/json" -Body '{"default_spend_ceiling_usd": 77.5, "exact_cache_enabled": true, "semantic_cache_enabled": true}' -TimeoutSec 3
    if ($CfgResp.status -ne "updated") {
        throw "Unexpected /v1/local/config response"
    }
    if (-not (Test-Path $SettingsPath)) {
        throw "Expected local_settings.json at $SettingsPath"
    }

    Stop-Process -Id $GatewayProc.Id -Force -ErrorAction SilentlyContinue
    $GatewayProc = $null
    $Report.steps.launch_and_smoke = "PASS"

    Write-Host "[4/5] Verifying in-place upgrade preserves user data..." -ForegroundColor Yellow
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $InstallScript -TargetDir $TargetDir -SkipBuild -Silent
    if ($LASTEXITCODE -ne 0) {
        throw "Upgrade install failed with exit code $LASTEXITCODE"
    }
    $SavedCfg = Get-Content $SettingsPath -Raw | ConvertFrom-Json
    if ([double]$SavedCfg.default_spend_ceiling_usd -ne 77.5) {
        throw "Upgrade overwrote or lost user settings"
    }
    $Report.steps.upgrade = "PASS"

    Write-Host "[5/5] Running silent uninstall with data purge..." -ForegroundColor Yellow
    $UninstallScript = Join-Path $TargetDir "uninstall.ps1"
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $UninstallScript -TargetDir $TargetDir -Silent -PurgeData
    if ($LASTEXITCODE -ne 0) {
        throw "uninstall.ps1 failed with exit code $LASTEXITCODE"
    }
    if (Test-Path $TargetDir) {
        throw "Residual files remain at $TargetDir after purge"
    }
    $Report.steps.uninstall_purge = "PASS"
    $Report.overall = "PASS"

    if (-not $ReportPath) {
        $ReportPath = Join-Path $DistDir "clean-vm-acceptance-report.json"
    }
    $Report | ConvertTo-Json -Depth 6 | Set-Content -Path $ReportPath -Encoding UTF8
    Write-Host "[+] Clean-VM Acceptance PASSED. Report: $ReportPath" -ForegroundColor Green
} finally {
    if ($GatewayProc -and -not $GatewayProc.HasExited) {
        Stop-Process -Id $GatewayProc.Id -Force -ErrorAction SilentlyContinue
    }
    $env:PATH = $SavedPath
    $env:SUNBORN_LOCAL_SETTINGS_PATH = $SavedSettingsEnv
    $env:SUNBORN_LOCAL_CACHE_DIR = $SavedCacheEnv
    Remove-Item -Path $StageDir -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $TargetDir -Recurse -Force -ErrorAction SilentlyContinue
}
