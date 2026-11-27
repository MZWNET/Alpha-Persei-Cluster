@echo off
chcp 65001 >nul
title AetherGazer · Standard Release Builder
cd /d "%~dp0.."

echo ======================================================================
echo           AetherGazer · Standard Release Builder
echo ======================================================================
echo.
echo Collecting whitelisted assets, compacting the database and sealing the ZIP...
echo.

python server\tools\build_release_package.py
if errorlevel 1 (
    echo.
    echo [ERROR] Build failed, see the log above.
    pause
    exit /b 1
)

echo.
echo ======================================================================
echo [DONE] Release package delivered to the desktop debug-output folder!
echo ======================================================================
pause
