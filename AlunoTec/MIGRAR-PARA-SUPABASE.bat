@echo off
setlocal
chcp 65001 >nul
title AlunoTec - Migrar banco para Supabase
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 22.16 ou superior para migrar o banco.
  pause
  exit /b 1
)
call backend\dependencies.bat
if errorlevel 1 (
  pause
  exit /b 1
)
node backend\migrate.js
set "ALUNOTEC_EXIT_CODE=%errorlevel%"
echo.
pause
exit /b %ALUNOTEC_EXIT_CODE%
