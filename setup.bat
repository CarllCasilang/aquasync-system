@echo off
title AquaSync Setup and Launcher
color 0B

echo ==================================================
echo        AQUASYNC - AUTOMATED SETUP AND START
echo ==================================================
echo.

REM 1. Check if Node.js is installed
node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed on this PC.
    echo Please download and install Node.js LTS from https://nodejs.org/
    pause
    exit /b 1
)
echo [OK] Node.js detected:
node -v
echo.

REM 2. Check if .env exists; if not, copy from .env.example if available
if not exist ".env" (
    if exist ".env.example" (
        echo [INFO] Creating .env from .env.example...
        copy ".env.example" ".env" >nul
    ) else (
        echo [WARNING] No .env file found. Make sure DB credentials match your MySQL setup.
    )
)

REM 3. Install dependencies
if not exist "node_modules" (
    echo [INFO] Installing npm packages...
    call npm install
    if %errorlevel% neq 0 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
) else (
    echo [OK] node_modules already exists. Running npm install to ensure sync...
    call npm install
)

echo.
echo [REMINDER] Make sure MySQL (XAMPP / MySQL Service) is running
echo and your database is already imported before opening the app.
echo.

REM 4. Start the server
echo [INFO] Starting AquaSync server...
if exist "server.js" (
    node server.js
) else (
    call npm start
)

pause