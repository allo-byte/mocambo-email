@echo off
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo No se encontro Node.js. Instalalo desde https://nodejs.org ^(version 18+^) y vuelve a intentar.
  pause
  exit /b 1
)

if not exist "config\.env" (
  copy "config\.env.example" "config\.env" >nul
  echo Se creo config\.env con valores por defecto.
)

if not exist "backend\node_modules" (
  echo Instalando dependencias ^(solo la primera vez^)...
  call npm install --prefix backend
)

echo Iniciando servidor en http://localhost:3000
call npm start --prefix backend
