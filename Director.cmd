@echo off
cd /d "%~dp0"
set "APP=node_modules\electron\dist\electron.exe"
if exist "%APP%" goto abrir
echo Preparando Director por primera vez. Puede tardar unos minutos.
where node >nul 2>nul || (echo Falta Node.js. Instalalo desde https://nodejs.org y vuelve a abrir este archivo. & pause & exit /b 1)
if not exist node_modules\electron call npm install
node node_modules\electron\install.js
if not exist "%APP%" (echo No se pudo preparar. Revisa tu conexion a internet. & pause & exit /b 1)
:abrir
start "" "%APP%" "%~dp0."
