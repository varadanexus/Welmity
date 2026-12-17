param(
 [ValidateSet('Install','Status','Remove')][string]$Action='Status',
 [ValidateSet('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')][string]$Day='Sunday',
 [ValidatePattern('^(?:[01]\d|2[0-3]):[0-5]\d$')][string]$At='03:00'
)
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$name='WELMITY-AMITY-Medical-Refresh'
$marker='WELMITY AMITY managed public terminology refresh v1'
$task=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($task -and $task.Description -ne $marker){throw 'Task name already occupied by another task; no changes made.'}
if($Action -eq 'Status'){
 if(-not $task){Write-Output 'Not registered.';return}
 $task | Select-Object TaskName,State,Description
 Get-ScheduledTaskInfo -TaskName $name -TaskPath '\' | Select-Object LastRunTime,LastTaskResult,NextRunTime,NumberOfMissedRuns
 return
}
if($Action -eq 'Remove'){if($task){Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false};Write-Output 'Schedule removed; medical index unchanged.';return}
if((Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).name -ne 'welmity'){throw 'Run in the WELMITY project.'}
$script=Join-Path $root 'amity-refresh-managed.mjs'
if(-not (Test-Path -LiteralPath $script -PathType Leaf)){throw 'Managed refresh script missing.'}
if($task -and $task.State -eq 'Running'){throw 'Refresh running; do not change its schedule.'}
$node=(Get-Command node.exe -CommandType Application).Source
$user=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$when=[datetime]::ParseExact($At,'HH:mm',[Globalization.CultureInfo]::InvariantCulture)
$trigger=New-ScheduledTaskTrigger -Weekly -DaysOfWeek $Day -At $when
$exec=New-ScheduledTaskAction -Execute $node -Argument ('"'+$script+'"') -WorkingDirectory $root
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName $name -TaskPath '\' -Description $marker -Action $exec -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Get-ScheduledTaskInfo -TaskName $name -TaskPath '\' | Select-Object LastRunTime,LastTaskResult,NextRunTime
Write-Output "Weekly schedule registered: $Day $At local time. Runs only while your user is signed in; no wake or admin privileges requested."
