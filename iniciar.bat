@echo off
chcp 65001 >nul
title Convenios UNLPam
cd /d "%~dp0"
set "PHP=C:\xampp\php\php.exe"

echo Recorda tener MySQL iniciado en XAMPP.
echo Para probar en el celular, la PC y el celular deben estar en el mismo Wi-Fi.
echo Se abren 3 ventanas: API (8000), web (3000) y app movil (Expo). No las cierres.
start "API - Convenios UNLPam" cmd /k "cd /d "%~dp0backend" && "%PHP%" artisan serve --host=0.0.0.0 --port=8000"
start "WEB - Convenios UNLPam" cmd /k "cd /d "%~dp0web" && npm run dev"
start "MOVIL - Convenios UNLPam" cmd /k "cd /d "%~dp0mobile" && npx expo start --dev-client -c"
timeout /t 12 /nobreak >nul
start "" http://localhost:3000