@echo off
chcp 65001 >nul
cd /d "%~dp0"
title FORGE
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est introuvable. Installez-le depuis https://nodejs.org puis relancez.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Premiere utilisation : installation des composants necessaires, un instant...
  call npm install --omit=dev
  if errorlevel 1 (
    echo L'installation a echoue. Verifiez la connexion Internet puis relancez.
    pause
    exit /b 1
  )
)
echo.
echo FORGE (console) demarre : la fenetre FORGE va s'ouvrir.
echo Fermer la fenetre FORGE (ou cette console) arrete FORGE. Journal : %%APPDATA%%\mon-editeur\forge.log
echo.
node serveur\index.js
if errorlevel 1 (
  echo.
  echo FORGE s'est arrete (erreur).
  pause
)
