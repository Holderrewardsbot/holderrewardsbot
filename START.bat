@echo off
chcp 65001 >nul
title Holder Rewards
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js ist nicht installiert.
  echo  Bitte von https://nodejs.org die Version "LTS" installieren
  echo  und danach diese Datei erneut per Doppelklick starten.
  echo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo  Erster Start: benoetigte Pakete werden installiert ...
  call npm install --no-fund --no-audit
  if errorlevel 1 (
    echo  Installation fehlgeschlagen. Internetverbindung pruefen und erneut starten.
    pause
    exit /b 1
  )
)

node scripts\menu.js
