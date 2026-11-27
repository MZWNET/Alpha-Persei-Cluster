@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
title AetherGazer · Offline Server
set "SCRIPT_DIR=%~dp0"
set "ROOT=%SCRIPT_DIR%.."
for %%I in ("%ROOT%") do set "ROOT=%%~fI"

set "PYTHON_EXE=python"
if exist "%ROOT%\runtime\python\python.exe" set "PYTHON_EXE=%ROOT%\runtime\python\python.exe"

cd /d "%ROOT%"
if errorlevel 1 exit /b 1
"%PYTHON_EXE%" -X utf8 -B -m server.main %*
set "SERVER_EXIT_CODE=%ERRORLEVEL%"
if not "%SERVER_EXIT_CODE%"=="0" if "%~1"=="" pause
exit /b %SERVER_EXIT_CODE%
