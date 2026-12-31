@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
echo Checking the offline package. Please keep this window open.
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $zip=(Get-ChildItem -LiteralPath . -Filter 'Radar-Windows-x64-d0dcc20.zip' -File | Select-Object -First 1).FullName; if ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($zip))).Replace('-','') -ne 'a148e96c5ef30e90c5c4c84efa9c7011a88732e762af183a5976fae93c15ff46'){throw 'Please extract the original package again.'}; $dir=Join-Path $env:TEMP ('PC-Radar-'+[guid]::NewGuid().ToString('N')); [void][Reflection.Assembly]::LoadWithPartialName('System.IO.Compression.FileSystem'); [IO.Compression.ZipFile]::ExtractToDirectory($zip,$dir); $app=(Get-ChildItem -LiteralPath $dir -Directory | Select-Object -First 1).FullName; Set-Location -LiteralPath $app; $env:PICKPC_HOME=Join-Path $dir 'demo'; $opts=@('--offline'); if($env:RADAR_DEMO_TEST -eq '1'){$opts+='--no-browser'}; & '.\runtime\python.exe' -B -X utf8 -u 'pickpc\server.py' @opts; exit $LASTEXITCODE"
if errorlevel 1 pause
