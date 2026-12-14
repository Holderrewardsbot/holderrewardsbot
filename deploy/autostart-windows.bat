@echo off
rem Startet Bot + Webseite direkt (ohne Menue). Fuer den Autostart-Ordner (Win+R -> shell:startup).
chcp 65001 >nul
title Holder Rewards (laeuft)
cd /d "%~dp0.."
if not exist .env (
  echo Noch nicht eingerichtet. Bitte zuerst START.bat ausfuehren.
  pause
  exit /b 1
)
:loop
node --env-file=.env src\index.js
echo Bot wurde beendet. Neustart in 30 Sekunden (Fenster schliessen zum Stoppen) ...
timeout /t 30 >nul
goto loop
