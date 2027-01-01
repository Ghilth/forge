' FORGE sans fenetre noire : lance "node serveur\index.js" cache (wscript.exe FORGE.vbs, cible du raccourci).
' Le serveur ouvre lui-meme la fenetre FORGE et s'arrete quand on la ferme ; ses messages vont dans
' %APPDATA%\mon-editeur\forge.log. Pour voir la console : FORGE.bat.
' Fichier en ASCII : les accents passent par ChrW (wscript lit les .vbs dans la page de code du systeme).
Option Explicit

Dim sh, fso, dossier, journal, e, a, rc
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dossier = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dossier
journal = sh.ExpandEnvironmentStrings("%APPDATA%") & "\mon-editeur\forge.log"
e = ChrW(233) ' e accent aigu
a = ChrW(224) ' a accent grave

If sh.Run("cmd.exe /c where node.exe >nul 2>nul", 0, True) <> 0 Then
  If MsgBox("Node.js est introuvable : FORGE en a besoin pour fonctionner." & vbCrLf & vbCrLf _
      & "Installez-le depuis https://nodejs.org puis relancez FORGE." & vbCrLf & vbCrLf _
      & "Ouvrir la page de t" & e & "l" & e & "chargement maintenant ?", _
      vbYesNo + vbExclamation, "FORGE") = vbYes Then
    sh.Run "https://nodejs.org"
  End If
  WScript.Quit 1
End If

If Not fso.FolderExists(dossier & "\node_modules") Then
  sh.Popup "Premi" & ChrW(232) & "re utilisation : installation des composants n" & e & "cessaires (il faut Internet)." _
    & vbCrLf & "FORGE s'ouvrira tout seul dans un instant.", 6, "FORGE", vbInformation
  If sh.Run("cmd.exe /c npm install --omit=dev", 0, True) <> 0 Then
    MsgBox "L'installation a " & e & "chou" & e & ". V" & e & "rifiez la connexion Internet puis relancez FORGE.", _
      vbExclamation, "FORGE"
    WScript.Quit 1
  End If
End If

' Attend la fin du serveur (wscript reste en veille, invisible) pour signaler un arret sur erreur.
rc = sh.Run("node.exe """ & dossier & "\serveur\index.js""", 0, True)
If rc <> 0 Then
  MsgBox "FORGE s'est arr" & ChrW(234) & "t" & e & " " & a & " cause d'une erreur." & vbCrLf & vbCrLf _
    & "D" & e & "tails : " & journal & vbCrLf _
    & "Pour voir ce qui se passe, lancez FORGE.bat (FORGE en mode console).", vbExclamation, "FORGE"
End If
