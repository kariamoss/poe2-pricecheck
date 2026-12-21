$ErrorActionPreference = 'Stop'

$TaskName = 'PoE2Pricecheck-MetaSync'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Resolve-Path (Join-Path $ScriptDir '..\..')
$StatePath = Join-Path $RepoRoot.Path '.cache\meta-publish-state.json'
$LogDir = Join-Path $RepoRoot.Path '.cache\meta-sync-logs'

Write-Host "=== Tache planifiee Windows : $TaskName ==="
$Task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($null -eq $Task) {
  Write-Host "  Statut       : non installee (lancer 'npm run meta:schedule:install')"
} else {
  $Info = Get-ScheduledTaskInfo -TaskName $TaskName
  Write-Host "  Etat         : $($Task.State)"
  Write-Host "  Dernier run  : $($Info.LastRunTime)"
  Write-Host "  Code retour  : $($Info.LastTaskResult)"
  Write-Host "  Prochain run : $($Info.NextRunTime)"
}

Write-Host ''
Write-Host "=== Etat de publication (.cache/meta-publish-state.json) ==="
if (Test-Path $StatePath) {
  Get-Content -Path $StatePath -Raw | Write-Host
} else {
  Write-Host "  (aucune publication locale enregistree pour l'instant)"
}

Write-Host "=== Dernier log ==="
if (Test-Path $LogDir) {
  $LatestLog = Get-ChildItem -Path $LogDir -Filter '*.log' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($null -ne $LatestLog) {
    Write-Host "  Fichier : $($LatestLog.FullName)"
    Write-Host '  --- 20 dernieres lignes ---'
    Get-Content -Path $LatestLog.FullName -Tail 20 | ForEach-Object { Write-Host "  $_" }
  } else {
    Write-Host "  (aucun fichier log)"
  }
} else {
  Write-Host "  (dossier log inexistant)"
}
