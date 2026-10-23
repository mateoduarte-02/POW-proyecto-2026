@echo off
chcp 65001 >nul
title Convenios UNLPam
cd /d "%~dp0"
set "PHP=C:\xampp\php\php.exe"

echo Recorda tener MySQL iniciado en XAMPP.
echo Se abren dos ventanas: API (puerto 8000) y web (puerto 3000). No las cierres mientras uses el sistema.
start "API - Convenios UNLPam" cmd /k "cd /d "%~dp0backend" && "%PHP%" artisan serve"
start "WEB - Convenios UNLPam" cmd /k "cd /d "%~dp0web" && npm run dev"
timeout /t 12 /nobreak >nul
start "" http://localhost:3000
