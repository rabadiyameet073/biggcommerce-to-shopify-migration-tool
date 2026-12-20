@echo off
setlocal
cd /d "%~dp0"
echo ===================================================
echo   BigCommerce to Shopify Migration Tool (local)
echo ===================================================

where python >nul 2>nul
if errorlevel 1 (
    echo Python was not found. Install Python 3.10 or newer from https://www.python.org/downloads/
    echo and tick "Add python.exe to PATH" during install.
    pause
    exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
    echo Node.js was not found. Install the LTS version from https://nodejs.org/
    pause
    exit /b 1
)

echo.
echo [1/4] Python environment...
if not exist ".venv\Scripts\python.exe" (
    python -m venv .venv
    if errorlevel 1 goto :fail
)
.venv\Scripts\python.exe -m pip install --quiet --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto :fail

echo.
echo [2/4] Frontend packages...
if not exist "frontend\node_modules" (
    call npm install --prefix frontend
    if errorlevel 1 goto :fail
)

echo.
echo [3/4] Building the web app...
call npm run build --prefix frontend
if errorlevel 1 goto :fail

echo.
echo [4/4] Starting the server at http://localhost:8000  (close this window to stop it)
start "" http://localhost:8000
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
goto :eof

:fail
echo.
echo Setup failed. Read the error above, fix it, and run start_platform.bat again.
pause
exit /b 1
