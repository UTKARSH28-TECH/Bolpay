@echo off
rem Starts BolPay: backend and frontend, each in its own window. Installs and changes nothing.
rem Each window runs this same file with an argument; STOP_BOLPAY.bat uses that to find them.
rem Set BOLPAY_NO_BROWSER=1 to skip opening the browser.
setlocal
set "SELF=%~f0"
set "ROOT=%~dp0"

if "%~1"=="bolpay-backend" goto backend
if "%~1"=="bolpay-frontend" goto frontend

cd /d "%ROOT%" || goto failed

where node >nul 2>&1 || goto no_node
where npm >nul 2>&1 || goto no_node
call :check_deps server || goto no_server_deps
call :check_deps client || goto no_client_deps
if not exist "server\.env" goto no_env

call :listening 5000 && goto busy
call :listening 5173 && goto busy

sc query MongoDB >nul 2>&1 || goto launch
sc query MongoDB | findstr "RUNNING" >nul || echo WARNING: the MongoDB Windows service is not running. The backend will fail until it is started.

:launch
echo Starting BolPay...
start "BolPay backend" cmd /k ^""%SELF%" bolpay-backend^"
start "BolPay frontend" cmd /k ^""%SELF%" bolpay-frontend^"

set TRIES=0
:wait
call :listening 5000 || goto not_yet
call :listening 5173 || goto not_yet
echo.
echo BolPay is running.
echo   Open:     http://localhost:5173
echo   Backend:  http://127.0.0.1:5000
if not defined BOLPAY_NO_BROWSER start "" "http://localhost:5173"
ping -n 8 127.0.0.1 >nul
exit /b 0

:not_yet
set /a TRIES+=1
if %TRIES% geq 40 goto slow
ping -n 2 127.0.0.1 >nul
goto wait

:backend
title BolPay backend
cd /d "%ROOT%server" && call npm start
goto :eof

:frontend
title BolPay frontend
rem --strictPort: sign-in only works on port 5173, so never move to another port.
cd /d "%ROOT%client" && call npm run dev -- --strictPort
goto :eof

rem Succeeds when every package listed in package.json is present.
:check_deps
pushd "%~1" || exit /b 1
node -e "const p=require('./package.json'),fs=require('fs');process.exit(Object.keys({...p.dependencies,...p.devDependencies}).every(n=>fs.existsSync('node_modules/'+n+'/package.json'))?0:1)"
set "RESULT=%errorlevel%"
popd
exit /b %RESULT%

:listening
netstat -ano | findstr /r /c:":%1 .*LISTENING" >nul
exit /b %errorlevel%

:no_node
echo Node.js was not found. Install Node.js 22 or newer from https://nodejs.org and try again.
goto failed

:no_server_deps
echo Backend packages are missing. Open a terminal in the BolPay folder and run:
echo     cd server
echo     npm install
goto failed

:no_client_deps
echo Frontend packages are missing. Open a terminal in the BolPay folder and run:
echo     cd client
echo     npm install
goto failed

:no_env
echo server\.env was not found. Copy server\.env.example to server\.env and set MONGODB_URI, for example:
echo     MONGODB_URI=mongodb://127.0.0.1:27017/bolpay
goto failed

:busy
echo Port 5000 or 5173 is already in use, so BolPay may already be running.
echo If so, open http://localhost:5173. Otherwise close the program using the port and try again.
goto failed

:slow
echo BolPay did not start within about a minute. Read the messages in the two BolPay windows.
goto failed

:failed
echo.
pause
exit /b 1
