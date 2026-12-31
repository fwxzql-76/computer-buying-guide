# Run as the current Windows user. No saved password or elevated account.
[CmdletBinding()]
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$taskName = 'PickPC-Radar-Daily-Quotes'
$signature = 'PickPC Radar | daily public catalog only'
$previous = Get-ScheduledTask -TaskName $taskName -TaskPath '\' -ErrorAction SilentlyContinue
if ($previous -and $previous.Description -ne $signature) {
    throw 'The task name is in use by another application.'
}
if ($Remove) {
    if ($previous) { Unregister-ScheduledTask -TaskName $taskName -TaskPath '\' -Confirm:$false }
    return
}
if (-not [Environment]::UserInteractive) {throw 'Run this installer from an interactive user session.'}
if ((Get-TimeZone).Id -ne 'China Standard Time') {throw 'Set up the task manually for 11:10 Beijing time on this time zone.'}
$project = Split-Path $PSScriptRoot -Parent
$python = Join-Path $project '.venv\Scripts\python.exe'
$pythonw = Join-Path $project '.venv\Scripts\pythonw.exe'
if (-not (Test-Path -LiteralPath $pythonw)) {throw 'Set up pickpc/.venv first.'}
& $python -I -B -c "import requests"
if ($LASTEXITCODE) { throw 'Install the project dependencies first.' }
# Only the reviewed worker snapshot will run. A later git pull does not change the task.
$base = Join-Path $env:LOCALAPPDATA 'PickPC-Radar'
$worker = Join-Path $base ('scheduled\' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $worker 'data'),(Join-Path $worker 'scripts') -Force | Out-Null
foreach ($file in @('server.py','sources.py','batch_prices.py','childjob.py','gpu_memory.py','hardware.py','live_prices.py','planner.py','price_quality.py','public_sources.py','retail.py','runner.py','store_quotes.py','schema.sql','scripts\daily_sync.py','data\quotes.json','data\rules.json','data\receipt.json','data\history.json')) {
    Copy-Item -LiteralPath (Join-Path $project $file) -Destination (Join-Path $worker $file)
}
$script = Join-Path $worker 'scripts\daily_sync.py'
& $python -I -B -X utf8 $script --check
if ($LASTEXITCODE) {throw 'Worker check failed.'}
$action = New-ScheduledTaskAction -Execute $pythonw -Argument ('-I -B -X utf8 "' + $script + '" --scheduled') -WorkingDirectory $worker
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours(11).AddMinutes(10))
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 12) -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 16)
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -TaskPath '\' -Description $signature -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Get-ScheduledTaskInfo -TaskName $taskName | Select-Object TaskName, NextRunTime
