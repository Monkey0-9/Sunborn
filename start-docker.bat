@echo off
setlocal enabledelayedexpansion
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
    echo [INFO] Docker Desktop is not running. Attempting to start it automatically...
    docker desktop start >nul 2>nul
    if errorlevel 1 (
        set "DOCKER_DESKTOP_EXE="
        if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" set "DOCKER_DESKTOP_EXE=%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
        if not defined DOCKER_DESKTOP_EXE if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" set "DOCKER_DESKTOP_EXE=%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
        if not defined DOCKER_DESKTOP_EXE if exist "%LOCALAPPDATA%\Docker\Docker\Docker Desktop.exe" set "DOCKER_DESKTOP_EXE=%LOCALAPPDATA%\Docker\Docker\Docker Desktop.exe"

        if not defined DOCKER_DESKTOP_EXE (
            echo [ERROR] Could not find Docker Desktop.exe automatically.
            echo         Please start Docker Desktop manually, wait for it to say "Engine running", and try again.
            pause
            exit /b 1
        )
        start "" "!DOCKER_DESKTOP_EXE!"
    )

    echo [INFO] Waiting for Docker engine to become ready (up to 90s^)...
    set /a TRIES=0
    :wait_docker
    timeout /t 3 /nobreak >nul
    docker info >nul 2>nul
    if not errorlevel 1 goto docker_ready
    set /a TRIES+=1
    if !TRIES! GEQ 30 (
        echo.
        echo [ERROR] Timed out waiting for Docker Desktop to start.
        echo         Please wait until Docker Desktop finishes starting, then re-run start-docker.bat.
        pause
        exit /b 1
    )
    <nul set /p=.
    goto wait_docker
)

:docker_ready
echo [OK] Docker engine is running.
echo.

where python >nul 2>nul
if %errorlevel%==0 (
    python scripts\docker_launch.py --up --build --open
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
