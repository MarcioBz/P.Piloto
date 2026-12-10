@echo off
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22||major===22&&minor>=16?0:1)" >nul 2>nul
if errorlevel 1 (
  echo Use Node.js 22.16 ou superior. Node.js 24 e recomendado.
  exit /b 1
)
if exist "%~dp0node_modules\pg\package.json" exit /b 0
where npm >nul 2>nul
if errorlevel 1 (
  echo O npm nao foi encontrado. Reinstale o Node.js com o npm incluido.
  exit /b 1
)
echo Preparando a dependencia PostgreSQL do AlunoTec. Isso ocorre na primeira execucao.
call npm --prefix "%~dp0." ci --omit=dev --ignore-scripts --no-audit --no-fund
exit /b %errorlevel%
