$ErrorActionPreference = 'Stop'

$TaskName = 'PoE2Pricecheck-MetaSync'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..\..')
$LauncherVbs = Join-Path $ScriptDir 'run-meta-sync-hidden.vbs'

if (-not (Test-Path $LauncherVbs)) {
  throw "Lanceur introuvable : $LauncherVbs"
}

$CurrentUser = "$env:USERDOMAIN\$env:USERNAME"
if ([string]::IsNullOrWhiteSpace($env:USERDOMAIN)) {
  $CurrentUser = $env:USERNAME
}

$Action = New-ScheduledTaskAction `
  -Execute 'wscript.exe' `
  -Argument "//B //NoLogo `"$LauncherVbs`"" `
  -WorkingDirectory $RepoRoot.Path

# 1) Logon trigger with 3-minute delay
$LogonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $CurrentUser
$LogonTrigger.Delay = 'PT3M'

# 2) Repeating trigger every 4 hours (indefinite) for automatic catch-up when PC wakes or PoE2 closes
$RepeatTrigger = New-ScheduledTaskTrigger `
  -Once `
  -At (Get-Date).AddMinutes(5) `
  -RepetitionInterval (New-TimeSpan -Hours 4)

$Settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2) `
  -MultipleInstances IgnoreNew

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger @($LogonTrigger, $RepeatTrigger) `
  -Settings $Settings `
  -Description 'Calibration bi-hebdomadaire locale PoE2 meta-sync (silencieuse, respecte PoE2, intervalle 84h).' `
  -Force | Out-Null

Write-Host "Tache planifiee '$TaskName' enregistree avec succes (utilisateur : $CurrentUser, sans droits admin)."
Write-Host "  Declencheurs : ouverture de session (+3 min) et repetition toutes les 4h"
Write-Host "  Lanceur      : $LauncherVbs"
Write-Host "  Repertoire   : $($RepoRoot.Path)"
Write-Host "  Verification : npm run meta:schedule:status"
