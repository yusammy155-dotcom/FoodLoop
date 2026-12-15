@echo off
cd /d "%~dp0backend"

echo ==========================================
echo   FoodLoop starting...
echo ==========================================
echo.

python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python not found!
    echo Please install Python 3.9+ and check "Add to PATH".
    echo.
    pause
    exit /b
)

python --version
echo.

echo Starting server... Browser will open in 3 seconds.
echo URL: http://127.0.0.1:8000
echo Close this window to stop.
echo ==========================================
echo.

start "" /min cmd /c "timeout /t 3 /nobreak >nul && start http://127.0.0.1:8000"

python main.py

echo.
echo ==========================================
echo   Server stopped. Screenshot this window.
echo ==========================================
pause
