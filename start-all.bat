@echo off
echo Starting MedVault Rx (Django Backend + React Frontend)...
if exist "D:\mysql-8.0\start-mysql.bat" (
    call "D:\mysql-8.0\start-mysql.bat"
    timeout /t 2 /nobreak >nul
)
start "MedVault Rx Backend (8000)" cmd /k "cd /d "%~dp0backend" && python manage.py runserver 127.0.0.1:8000"
start "MedVault Rx Frontend (5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"
echo Backend: http://127.0.0.1:8000/api/
echo Frontend: http://127.0.0.1:5173/
