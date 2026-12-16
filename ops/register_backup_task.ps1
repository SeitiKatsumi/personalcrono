param([string]$PythonPath = '')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if (-not $PythonPath) {
    $PythonPath = (& python -c 'import sys; print(sys.executable)').Trim()
}
if (-not (Test-Path -LiteralPath $PythonPath -PathType Leaf)) { throw 'Python executable not found' }
$windowlessPython = Join-Path (Split-Path -Parent $PythonPath) 'pythonw.exe'
if (Test-Path -LiteralPath $windowlessPython -PathType Leaf) { $PythonPath = $windowlessPython }
$configuration = Join-Path $projectRoot '.private/offsite-backup-config.json'
if (-not (Test-Path -LiteralPath $configuration -PathType Leaf)) { throw 'Configure the dedicated SFTP identity before scheduling' }
$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$taskName = 'Meu Personal Crono - Copia externa'
$arguments = '"' + (Join-Path $PSScriptRoot 'download_backups.py') + '" --config "' + $configuration + '"'
$action = New-ScheduledTaskAction -Execute $PythonPath -Argument $arguments -WorkingDirectory $projectRoot
$interval = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 6)
$logon = New-ScheduledTaskTrigger -AtLogOn -User $identity
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($interval, $logon) -Principal $principal -Settings $settings -Description 'Downloads encrypted Crono backups using its dedicated read-only SFTP key. Runs only while this user is logged in; no account password is stored.' -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Output 'Encrypted backup copy task registered and started.'
