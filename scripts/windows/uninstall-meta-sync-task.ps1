$ErrorActionPreference = 'Stop'

$TaskName = 'PoE2Pricecheck-MetaSync'
$Existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue

if ($null -eq $Existing) {
  Write-Host "Aucune tache planifiee '$TaskName' trouvee."
  exit 0
}

Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
Write-Host "Tache planifiee '$TaskName' supprimee."
