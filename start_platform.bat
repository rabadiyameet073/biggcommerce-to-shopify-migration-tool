@echo off
echo ===================================================
echo 🚀 Starting BigCommerce to Shopify Migration Platform
echo ===================================================

:: 1. Build React Frontend
echo.
echo 📦 Step 1: Building React Frontend...
cd frontend
call npm run build
if %ERRORLEVEL% neq 0 (
    echo.
    echo ❌ Error: Failed to build frontend assets.
    echo Please ensure Node.js is installed and you ran 'npm install' inside the 'frontend' folder.
    pause
    exit /b %ERRORLEVEL%
)
cd ..

:: 2. Launch Browser in Background
echo.
echo 🌐 Step 2: Preparing to open browser...
start http://localhost:8000

:: 3. Run FastAPI Backend Server
echo.
echo ⚡ Step 3: Launching FastAPI Backend Server...
.venv\Scripts\python.exe -m uvicorn backend.main:app --port 8000
if %ERRORLEVEL% neq 0 (
    echo.
    echo ❌ Error: Failed to start backend server.
    echo Please ensure the virtual environment is set up at .venv and dependencies are installed.
    pause
    exit /b %ERRORLEVEL%
)
