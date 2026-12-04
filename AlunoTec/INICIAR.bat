@echo off
cd /d "%~dp0backend"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale Node.js 22.13 ou superior.
  pause
  exit /b 1
)
if not exist ".env" (
  echo Configure backend\.env usando backend\.env.example antes de iniciar.
  pause
  exit /b 1
)
node server.js
pause
