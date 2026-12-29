@echo off
chcp 65001 >nul
cd /d "%~dp0pickpc" || exit /b 1
call ".\启动机选.cmd"
