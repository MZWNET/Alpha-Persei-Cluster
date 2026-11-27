@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
title AetherGazer · Offline Server
set "SCRIPT_DIR=%~dp0"
set "ROOT=%SCRIPT_DIR%.."
for %%I in ("%ROOT%") do set "ROOT=%%~fI"

if exist "%ROOT%\server\main.py" (
    set "SERVER_DIR=%ROOT%\server"
) else (
    set "SERVER_DIR=%ROOT%"
)

set "PYTHON_EXE=python"
if exist "%ROOT%\runtime\python\python.exe" set "PYTHON_EXE=%ROOT%\runtime\python\python.exe"

cd /d "%SERVER_DIR%"
if errorlevel 1 exit /b 1
"%PYTHON_EXE%" -X utf8 -B "%SERVER_DIR%\main.py" %*
set "SERVER_EXIT_CODE=%ERRORLEVEL%"
if not "%SERVER_EXIT_CODE%"=="0" if "%~1"=="" pause
exit /b %SERVER_EXIT_CODE%
