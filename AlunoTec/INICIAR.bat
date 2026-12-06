@echo off
setlocal
chcp 65001 >nul
title AlunoTec - Servidor local
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js não encontrado. Instale Node.js 22.16 ou superior.
  pause
  exit /b 1
)
if not exist "backend\server.js" (
  echo A pasta está incompleta. Extraia toda a pasta AlunoTec antes de iniciar.
  pause
  exit /b 1
)
if not exist "index.html" (
  echo Falta o arquivo index.html na pasta principal do AlunoTec.
  echo Extraia todos os arquivos do ZIP, incluindo os arquivos fora das subpastas.
  pause
  exit /b 1
)
if not exist "backend\.env" (
  echo Configure backend\.env usando backend\.env.example antes de iniciar.
  pause
  exit /b 1
)
echo Iniciando o AlunoTec. Aguarde o endereço do sistema aparecer abaixo.
call backend\dependencies.bat
if errorlevel 1 (
  pause
  exit /b 1
)
cd /d "%~dp0backend"
node server.js
set "ALUNOTEC_EXIT_CODE=%errorlevel%"
echo.
echo O servidor foi encerrado. Esta janela permanece aberta para conferir as mensagens.
pause
exit /b %ALUNOTEC_EXIT_CODE%
