<#
.SYNOPSIS
  Starts the entire Sunborn Platform: Axum Rust Gateway (8080) and Next.js Control Plane (3000).
.DESCRIPTION
  This script boots both the high-throughput asynchronous Axum backend gateway
  and the Next.js 15 enterprise frontend control plane with health check verification.
#>

$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "   SUNBORN ENTERPRISE CONTROL PLANE & SEMANTIC GATEWAY LAUNCHER" -ForegroundColor White
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. Verify Rust Toolchain
Write-Host "`n[1/4] Checking Rust runtime toolchain..." -ForegroundColor Yellow
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw "Rust 'cargo' was not found in PATH. Install Rust from https://rustup.rs and try again."
}
$cargoVersion = & cargo --version
Write-Host "      Detected $cargoVersion" -ForegroundColor Green

# 2. Check if Gateway is already running on port 8080
Write-Host "`n[2/4] Checking Sunborn Gateway (Port 8080)..." -ForegroundColor Yellow
$gatewayRunning = $false
$gatewayProcess = $null
try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:8080/health" -TimeoutSec 1 -ErrorAction SilentlyContinue
    if ($res.status -eq "healthy") {
        $gatewayRunning = $true
        Write-Host "      Sunborn Gateway is already running and healthy at http://127.0.0.1:8080" -ForegroundColor Green
    }
} catch {
    $gatewayRunning = $false
}

if (-not $gatewayRunning) {
    Write-Host "      Building Sunborn Gateway binary..." -ForegroundColor Cyan
    & cargo build --bin sunborn-gateway
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to build sunborn-gateway (exit code $LASTEXITCODE)."
    }

    Write-Host "      Launching Sunborn Gateway Axum Server on http://0.0.0.0:8080..." -ForegroundColor Cyan
    $env:SUNBORN_ENV = "development"
    $env:SUNBORN_CACHE_BACKEND = "memory"
    $env:SUNBORN_VECTOR_BACKEND = "memory"
    $env:SUNBORN_DB_BACKEND = "memory"
    if (-not $env:SUNBORN_ADMIN_KEY) {
        $env:SUNBORN_ADMIN_KEY = "admin-secret-dev-key"
    }

    $gatewayProcess = Start-Process -FilePath "cargo" -ArgumentList "run", "--bin", "sunborn-gateway" -WindowStyle Minimized -PassThru

    Write-Host "      Waiting for gateway to initialize..." -NoNewline
    $ready = $false
    for ($i = 0; $i -lt 120; $i++) {
        if ($gatewayProcess.HasExited) {
            break
        }
        Start-Sleep -Milliseconds 500
        try {
            $check = Invoke-RestMethod -Uri "http://127.0.0.1:8080/health" -TimeoutSec 1 -ErrorAction SilentlyContinue
            if ($check.status -eq "healthy") {
                $ready = $true
                break
            }
        } catch {}
        Write-Host "." -NoNewline
    }
    Write-Host ""
    if ($ready) {
        Write-Host "      Sunborn Gateway successfully online and responding at http://127.0.0.1:8080" -ForegroundColor Green
    } else {
        Write-Host "      Warning: Gateway health check timed out. Continuing with standalone mode." -ForegroundColor Yellow
    }
}

# 3. Check Node.js and Frontend dependencies
Write-Host "`n[3/4] Checking Node.js frontend runtime..." -ForegroundColor Yellow
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js was not found in PATH. Install Node.js 20+ from https://nodejs.org and try again."
}
$nodeVersion = & node --version
Write-Host "      Detected Node.js $nodeVersion" -ForegroundColor Green

if (-not (Test-Path -Path "site/node_modules")) {
    Write-Host "      Installing frontend (site) node dependencies..." -ForegroundColor Cyan
    Push-Location site
    try {
        npm ci
        if ($LASTEXITCODE -ne 0) { npm install }
    } finally {
        Pop-Location
    }
}

# 4. Start Next.js Showcase & Playground on http://localhost:3000
Write-Host "`n[4/4] Starting Sunborn Showcase & Playground on http://localhost:3000..." -ForegroundColor Yellow
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  SUNBORN IS LIVE:" -ForegroundColor White
Write-Host "  -> Showcase & Playground: http://localhost:3000" -ForegroundColor Green
Write-Host "  -> Gateway Backend:       http://127.0.0.1:8080" -ForegroundColor Green
Write-Host "  -> Gateway Health:        http://127.0.0.1:8080/health" -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan

Push-Location site
try {
    Start-Process "http://localhost:3000"
    npm run dev
} finally {
    Pop-Location
    if ($gatewayProcess -and -not $gatewayProcess.HasExited) {
        Write-Host "`nStopping Sunborn Gateway (PID $($gatewayProcess.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $gatewayProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
