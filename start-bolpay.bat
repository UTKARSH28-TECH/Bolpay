@echo off
REM Starts the BolPay backend (port 5000) and frontend (port 5173) in two windows.
REM Requires the MongoDB Windows service (installed, set to start automatically).
start "BolPay backend" cmd /k "cd /d %~dp0server && npm start"
start "BolPay frontend" cmd /k "cd /d %~dp0client && npm run dev"
timeout /t 6 >nul
start http://localhost:5173
