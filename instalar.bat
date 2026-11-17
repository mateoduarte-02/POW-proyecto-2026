@echo off
chcp 65001 >nul
title Convenios UNLPam - Instalacion
cd /d "%~dp0"

set "PHP=C:\xampp\php\php.exe"
set "MYSQL=C:\xampp\mysql\bin\mysql.exe"

if not exist "%PHP%" (echo No se encontro PHP en %PHP%. Instala XAMPP en C:\xampp. & pause & exit /b 1)
if not exist "backend\vendor\autoload.php" (echo Falta backend\vendor. Pedi el proyecto completo. & pause & exit /b 1)
where npm >nul 2>nul || (echo No se encontro Node.js. Instalalo desde nodejs.org & pause & exit /b 1)

echo [1/6] Verificando MySQL...
if not exist "%MYSQL%" (echo No se encontro mysql.exe en C:\xampp\mysql\bin. & pause & exit /b 1)
"%MYSQL%" -u root -e "SELECT 1" >nul 2>nul
if errorlevel 1 (echo MySQL NO esta corriendo. Abri el panel de XAMPP y presiona Start en MySQL. & pause & exit /b 1)

echo [2/6] Creando la base de datos si no existe...
"%MYSQL%" -u root -e "CREATE DATABASE IF NOT EXISTS convenios_unlpam CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" || goto error

echo [3/6] Configurando backend...
cd backend
if not exist ".env" copy ".env.example" ".env" >nul
"%PHP%" artisan key:generate --force || goto error

echo [4/6] Creando tablas y datos demo (BORRA lo que haya en la base)...
"%PHP%" artisan migrate:fresh --seed --force || goto error
cd ..

echo [5/6] Instalando dependencias de la web...
cd web
if not exist ".env.local" copy ".env.example" ".env.local" >nul
call npm install || goto error
cd ..

echo [6/6] Instalando dependencias de la app movil...
cd mobile
call npm install || goto error
cd ..

echo.
echo Instalacion terminada. Ahora ejecuta iniciar.bat
pause
exit /b 0

:error
echo.
echo Ocurrio un error. Copia el mensaje de arriba y pasalo al grupo.
pause
exit /b 1