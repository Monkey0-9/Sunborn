@echo off
setlocal
cd /d "%~dp0"

echo ============================================================================
echo   SUNBORN - One-Click Docker Launcher (Full Stack)
echo ============================================================================
echo.

where docker >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Docker is not installed.
    echo         Please install Docker Desktop: https://www.docker.com/products/docker-desktop/
    pause
    exit /b 1
)

docker info >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Docker Desktop is not running.
    echo         Please start Docker Desktop, wait for it to say "Engine running", and try again.
    pause
    exit /b 1
)

where python >nul 2>nul
if %errorlevel%==0 (
    python scripts\docker_launch.py --up --open
    if errorlevel 1 (
        echo.
        echo [ERROR] Launch failed. Check the messages above.
        pause
        exit /b 1
    )
) else (
    echo [INFO] Starting full Sunborn stack with Docker Compose...
    echo [INFO] First run may take a few minutes to build the Rust gateway and Next.js UI.
    docker compose up -d --build
    if errorlevel 1 (
        echo [ERROR] Docker Compose failed.
        pause
        exit /b 1
    )
    echo.
    echo [SUCCESS] Sunborn is starting!
    echo           Web Cockpit : http://localhost:3000
    echo           Gateway API : http://localhost:8080
    start "" http://localhost:3000
)

echo.
echo Press any key to close this window (containers will keep running in background).
pause >nul
