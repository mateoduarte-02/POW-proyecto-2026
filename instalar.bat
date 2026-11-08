@echo off
chcp 65001 >nul
title Convenios UNLPam - Instalacion
cd /d "%~dp0"

set "PHP=C:\xampp\php\php.exe"
if not exist "%PHP%" (
  echo No se encontro PHP en C:\xampp\php\php.exe
  echo Instala XAMPP en C:\xampp o edita la variable PHP en este archivo.
  pause & exit /b 1
)
if not exist "backend\vendor\autoload.php" (
  echo Falta la carpeta backend\vendor. Pedile el proyecto completo a quien tiene Composer.
  pause & exit /b 1
)
where npm >nul 2>nul || (echo No se encontro Node.js. Instalalo desde nodejs.org & pause & exit /b 1)

echo.
echo IMPORTANTE: MySQL tiene que estar iniciado en el panel de XAMPP
echo y tiene que existir la base de datos "convenios_unlpam" (phpMyAdmin - Nueva).
echo.
pause

cd backend
if not exist ".env" copy ".env.example" ".env" >nul
"%PHP%" artisan key:generate --force || goto error
"%PHP%" artisan migrate:fresh --seed --force || goto error
cd ..

cd web
if not exist ".env.local" copy ".env.example" ".env.local" >nul
call npm install || goto error
cd ..

echo Instalando dependencias de la app movil...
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
