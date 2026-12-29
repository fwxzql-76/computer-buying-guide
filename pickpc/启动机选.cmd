@echo off
setlocal
chcp 65001 >nul
call "%~dp0..\启动装机雷达.cmd" %*
exit /b %errorlevel%
