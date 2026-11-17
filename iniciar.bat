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

echo [2/2] Iniciando servidores...

start "Convenios - Backend" /D "%~dp0backend" %ComSpec% /K ""%PHP%" artisan serve"
start "Convenios - Web"     /D "%~dp0web"     %ComSpec% /K "npm run dev"
start "Convenios - Mobile"  /D "%~dp0mobile"  %ComSpec% /K "npm start"

echo.
echo Servidores iniciados en ventanas separadas.
echo Cierra cada ventana para detener el servidor correspondiente.
pause
exit /b 0