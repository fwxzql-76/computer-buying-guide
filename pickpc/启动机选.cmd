@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title PickPC
node need-build.mjs
if errorlevel 3 goto fail
if errorlevel 2 goto install
if errorlevel 1 goto build
goto serve
:install
call npm.cmd ci --prefer-offline --no-audit --no-fund
if errorlevel 1 goto fail
:build
call npm.cmd run build
if errorlevel 1 goto fail
:serve
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -X utf8 -B server.py --port 8456
) else (
  py -3 -X utf8 -B server.py --port 8456
)
if errorlevel 1 goto fail
exit /b 0
:fail
echo PickPC could not start. Please check Python and the build files.
pause
exit /b 1
