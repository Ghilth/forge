# Cree (ou remplace) le raccourci "FORGE" sur le Bureau et dans le menu Demarrer : il lance FORGE.vbs avec
# wscript.exe (aucune fenetre noire), avec l'icone assets\forge.ico. Retire l'ancien "Mon editeur" seulement
# s'il pointe vers le lanceur de ce dossier. Fichier en ASCII : les accents passent par [char].
$racine = Split-Path -Parent $PSScriptRoot
$shell = New-Object -ComObject WScript.Shell
$wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
$lanceur = Join-Path $racine 'FORGE.vbs'
$icone = Join-Path $racine 'assets\forge.ico'
$description = 'FORGE ' + [char]0x2014 + ' votre armure de code'

$dossiers = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
foreach ($dossier in $dossiers) {
  if (-not (Test-Path $dossier)) { New-Item -ItemType Directory -Path $dossier | Out-Null }
  $lien = Join-Path $dossier 'FORGE.lnk'
  $r = $shell.CreateShortcut($lien)
  $r.TargetPath = $wscript
  $r.Arguments = '"' + $lanceur + '"'
  $r.WorkingDirectory = $racine
  $r.IconLocation = $icone + ',0'
  $r.WindowStyle = 1
  $r.Description = $description
  $r.Save()
  Write-Output $lien
}

$bureau = [Environment]::GetFolderPath('Desktop')
$ancien = Join-Path $bureau ('Mon ' + [char]0x00E9 + 'diteur.lnk')
if (Test-Path $ancien) {
  $cible = $shell.CreateShortcut($ancien).TargetPath
  if ($cible -eq (Join-Path $racine 'Mon editeur.bat')) { Remove-Item $ancien; Write-Output "Ancien raccourci supprime : $ancien" }
}
