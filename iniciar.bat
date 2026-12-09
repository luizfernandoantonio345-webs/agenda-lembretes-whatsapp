@echo off
chcp 65001 >nul
title Agenda - iniciar
cd /d "%~dp0"

rem ---------- acha o Python ----------
set PY=python
where python >nul 2>nul || set PY=py
where %PY% >nul 2>nul || goto sem_python

where node >nul 2>nul || goto sem_node

rem ---------- primeira vez: instala o backend ----------
if exist backend\venv\Scripts\python.exe goto backend_ok
echo [1/2] Instalando o backend (so na primeira vez, pode demorar)...
%PY% -m venv backend\venv || goto erro
backend\venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt || goto erro
:backend_ok

rem ---------- primeira vez: instala o frontend ----------
if exist frontend\node_modules goto front_ok
echo [2/2] Instalando o frontend (so na primeira vez, pode demorar)...
pushd frontend
call npm install || (popd & goto erro)
popd
:front_ok

rem ---------- abre os dois, cada um na sua janela ----------
start "BACKEND (nao feche)" cmd /k "cd /d %~dp0backend && venv\Scripts\python.exe -m uvicorn main:app --reload --host 0.0.0.0"
start "FRONTEND (nao feche)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo Aguardando os servidores subirem...
timeout /t 8 >nul
start http://localhost:5173
echo.
echo Pronto! O sistema abriu no navegador (http://localhost:5173).
echo Para encerrar, feche as duas janelas pretas (BACKEND e FRONTEND).
timeout /t 5 >nul
exit /b 0

:sem_python
echo Python nao encontrado. Instale em python.org (marque "Add Python to PATH") e rode de novo.
pause
exit /b 1

:sem_node
echo Node.js nao encontrado. Instale a versao LTS em nodejs.org e rode de novo.
pause
exit /b 1

:erro
echo.
echo Algo deu errado na instalacao. Leia a mensagem acima e me mande.
pause
exit /b 1
