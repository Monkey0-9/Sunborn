<#
.SYNOPSIS
  Launches Windows Sandbox with a dynamically generated .wsb configuration
  pointing to the current repository checkout (no hardcoded local paths).
#>

param(
    [string]$Version = "1.0.0"
)

$ErrorActionPreference = "Stop"

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$DistDir = Join-Path $ProjectRoot "target\dist"
$ScriptsDir = Join-Path $ProjectRoot "scripts"

if (-not (Test-Path (Join-Path $DistDir "sunborn-desktop-v$Version-windows-x64.zip"))) {
    throw "Package not found in $DistDir. Run scripts/package-distribution.ps1 -Version $Version first."
}

$WsbContent = @"
<Configuration>
  <VGpu>Disable</VGpu>
  <Networking>Enable</Networking>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>$DistDir</HostFolder>
      <SandboxFolder>C:\SunbornDist</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
    <MappedFolder>
      <HostFolder>$ScriptsDir</HostFolder>
      <SandboxFolder>C:\SunbornScripts</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
  </MappedFolders>
  <LogonCommand>
    <Command>powershell.exe -NoExit -ExecutionPolicy Bypass -File C:\SunbornScripts\verify-clean-vm-acceptance.ps1 -DistDir C:\SunbornDist -Version $Version -ReportPath C:\Users\WDAGUtilityAccount\Desktop\clean-vm-acceptance-report.json</Command>
  </LogonCommand>
</Configuration>
"@

$TempWsb = Join-Path $env:TEMP "sunborn-clean-vm-$Version.wsb"
$WsbContent | Set-Content -Path $TempWsb -Encoding UTF8

if (-not (Get-Command WindowsSandbox.exe -ErrorAction SilentlyContinue)) {
    Write-Host "Generated Windows Sandbox config at: $TempWsb" -ForegroundColor Yellow
    Write-Warning "WindowsSandbox.exe was not found on this host (enable Windows Sandbox feature to launch)."
    exit 0
}

Start-Process "WindowsSandbox.exe" -ArgumentList "`"$TempWsb`""
