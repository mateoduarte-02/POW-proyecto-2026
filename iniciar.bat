@echo off
chcp 65001 >nul
title Convenios UNLPam - Iniciar
cd /d "%~dp0"

set "PHP=C:\xampp\php\php.exe"
set "MYSQL=C:\xampp\mysql\bin\mysql.exe"


if not exist "backend\.env" (
    echo Falta backend\.env. Ejecuta instalar.bat primero.
    pause & exit /b 1
)
if not exist "backend\vendor\autoload.php" (
    echo Falta backend\vendor. Ejecuta instalar.bat primero.
    pause & exit /b 1
)
if not exist "web\node_modules" (
    echo Falta web\node_modules. Ejecuta instalar.bat primero.
    pause & exit /b 1
)
if not exist "mobile\node_modules" (
    echo Falta mobile\node_modules. Ejecuta instalar.bat primero.
    pause & exit /b 1
)

echo [1/2] Verificando MySQL...
"%MYSQL%" -u root -e "SELECT 1" >nul 2>nul
if errorlevel 1 (
    echo MySQL NO esta corriendo. Inicielo en el panel de XAMPP.
    pause & exit /b 1
)

echo Detectando la direccion de red de esta PC...
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "$route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1; Get-NetIPAddress -InterfaceIndex $route.InterfaceIndex -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress"`) do set "LAN_IP=%%I"
if not defined LAN_IP (
    echo No se pudo detectar la IP de red de esta PC.
    pause & exit /b 1
)
set "EXPO_PUBLIC_API_URL=http://%LAN_IP%:8000/api"

echo [2/2] Iniciando servidores...

start "Convenios - Backend" /D "%~dp0backend" %ComSpec% /K ""%PHP%" artisan serve --host=0.0.0.0"
start "Convenios - Web"     /D "%~dp0web"     %ComSpec% /K "npm run dev"
start "Convenios - Mobile"  /D "%~dp0mobile"  %ComSpec% /K "npm start -- --dev-client"

echo.
echo Servidores iniciados en ventanas separadas.
echo API movil: %EXPO_PUBLIC_API_URL%
echo El telefono y esta PC deben estar en la misma red Wi-Fi.
echo Cierra cada ventana para detener el servidor correspondiente.
pause
exit /b 0