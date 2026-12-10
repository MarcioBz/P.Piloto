@echo off
setlocal
chcp 65001 >nul
title AlunoTec - Testar Supabase
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale Node.js 22.16 ou superior.
  pause
  exit /b 1
)
if not exist "backend\.env" (
  echo Configure DATABASE_URL pelo CONFIGURAR-CONEXOES.bat.
  pause
  exit /b 1
)
call backend\dependencies.bat
if errorlevel 1 (
  pause
  exit /b 1
)
node backend\check-connection.js
set "ALUNOTEC_EXIT_CODE=%errorlevel%"
echo.
pause
exit /b %ALUNOTEC_EXIT_CODE%
