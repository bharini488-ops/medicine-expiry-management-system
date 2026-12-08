@echo off
if exist "D:\mysql-8.0\start-mysql.bat" (
    call "D:\mysql-8.0\start-mysql.bat"
) else (
    echo Portable MySQL not found at D:\mysql-8.0. Ensure your MySQL service is running on port 3306.
)
