@echo off
setlocal
chcp 65001 >nul
title AlunoTec - Configurar conexoes
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale Node.js 22.16 ou superior.
  pause
  exit /b 1
)
if not exist "backend\configure.js" (
  echo Extraia toda a pasta AlunoTec antes de abrir o configurador.
  pause
  exit /b 1
)
echo Responda uma pergunta de cada vez. Use Ctrl+C para cancelar sem salvar.
echo.
node backend\configure.js
set "ALUNOTEC_EXIT_CODE=%errorlevel%"
echo.
pause
exit /b %ALUNOTEC_EXIT_CODE%
