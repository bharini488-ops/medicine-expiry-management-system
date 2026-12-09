@echo off
setlocal
echo ============================================================
echo   MedVault Rx - One-Time Portable Project Setup (Windows)
echo ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    echo Install Python 3.14 using: winget install --id Python.Python.3.14 -e
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js / npm is not installed or not in PATH.
    echo Install Node.js using: winget install --id OpenJS.NodeJS.24 -e
    exit /b 1
)

echo [1/5] Installing Python backend dependencies...
python -m pip install -r "%~dp0backend\requirements.txt"
if errorlevel 1 (
    echo [ERROR] Failed to install backend Python packages.
    exit /b 1
)

echo.
echo [2/5] Running database migrations (auto-creates backend\.env if missing)...
python "%~dp0backend\manage.py" migrate
if errorlevel 1 (
    echo [ERROR] Database migration failed. Check backend\.env configuration.
    exit /b 1
)

echo.
echo [3/5] Setting up Pharmacy Owner / Admin login...
if /i "%~1"=="--auto" (
    python "%~dp0backend\manage.py" ensure_owner --auto
) else (
    python "%~dp0backend\manage.py" ensure_owner
)
if errorlevel 1 (
    echo [ERROR] Failed to create owner account.
    exit /b 1
)

echo.
echo [4/5] Seeding sample pharmacy medicines, batches, and alerts...
python "%~dp0backend\manage.py" seed_demo_data
if errorlevel 1 (
    echo [ERROR] Failed to seed initial sample data.
    exit /b 1
)

echo.
echo [5/5] Installing React frontend dependencies...
pushd "%~dp0frontend"
call npm install
if errorlevel 1 (
    popd
    echo [ERROR] Failed to install frontend npm packages.
    exit /b 1
)
popd

echo.
echo ============================================================
echo   Setup Complete!
echo ============================================================
echo   Run app with : .\start-all.bat
echo   Or 2 terminals:
echo     Terminal 1: cd backend ^&^& python manage.py runserver 127.0.0.1:8000
echo     Terminal 2: cd frontend ^&^& npm run dev
echo.
echo   Open URL: http://127.0.0.1:5173/
echo ============================================================
endlocal
