@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-certificate.ps1" %*
