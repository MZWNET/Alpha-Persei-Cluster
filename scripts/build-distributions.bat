@echo off
chcp 65001 >nul
title AetherGazer · Full Distribution Builder (Portable ZIP + Inno Setup)
cd /d "%~dp0.."

echo ======================================================================
echo    AetherGazer · Full Distribution Pipeline (Portable + Setup)
echo ======================================================================
echo.

python server\tools\build_all_distributions.py
if errorlevel 1 (
    echo.
    echo [ERROR] Build pipeline failed, see the log above.
    pause
    exit /b 1
)

echo.
pause
