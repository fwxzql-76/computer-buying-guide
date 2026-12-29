@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" py -3 -m venv .venv
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto fail
echo 依赖已安装，可双击根目录的启动装机雷达。
pause
exit /b 0
:fail
echo 安装没有完成，请检查 Python 版本和网络。
pause
exit /b 1
