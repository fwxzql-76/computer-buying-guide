@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
title 装机雷达
if exist "pickpc\.venv\Scripts\python.exe" (
  "pickpc\.venv\Scripts\python.exe" -B -X utf8 start.py %*
) else (
  py -3 -B -X utf8 start.py %*
)
if errorlevel 1 (
  echo 启动未完成，请检查 Python 和 Node.js 是否已安装。
  pause
  exit /b 1
)
exit /b 0
