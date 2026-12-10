@echo off
setlocal
cd /d "%~dp0"

echo ============================================================================
echo   SUNBORN - One-Click Setup ^& Launcher
echo ============================================================================
echo.

where docker >nul 2>nul
if %errorlevel%==0 (
    echo [INFO] Docker detected. Launching full Sunborn stack with Docker...
    call "%~dp0start-docker.bat"
    exit /b %errorlevel%
)

where cargo >nul 2>nul
if %errorlevel%==0 (
    where node >nul 2>nul
    if %errorlevel%==0 (
        echo [INFO] Docker not found, but Rust + Node.js are installed.
        echo [INFO] Launching Sunborn locally in zero-config in-memory mode...
        powershell -ExecutionPolicy Bypass -File "%~dp0scripts\start-all.ps1"
        exit /b %errorlevel%
    )
)

echo [ERROR] Neither Docker nor (Rust + Node.js) was found on this computer.
echo.
echo   Easiest way (recommended for beginners):
echo     1. Install Docker Desktop: https://www.docker.com/products/docker-desktop/
echo     2. Run setup.bat again (or double-click start-docker.bat).
echo.
echo   Alternative (local developer mode without Docker):
echo     1. Install Rust:    https://rustup.rs
echo     2. Install Node.js: https://nodejs.org (v20+)
echo     3. Run setup.bat again.
echo.
pause
exit /b 1
