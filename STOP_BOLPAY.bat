@echo off
rem Closes only the two windows opened by START_BOLPAY.bat from this folder, and what runs inside them.
rem Other Node.js programs and MongoDB are left alone.
setlocal
set "BOLPAY_LAUNCHER=%~dp0START_BOLPAY.bat"
powershell -NoProfile -Command "$found = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -and $_.CommandLine.IndexOf($env:BOLPAY_LAUNCHER, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.CommandLine -match 'bolpay-(backend|frontend)' }); if ($found.Count -eq 0) { Write-Host 'No windows started by START_BOLPAY.bat are running.' } foreach ($p in $found) { taskkill /PID $p.ProcessId /T /F | Out-Null; Write-Host ('Closed BolPay window, process ' + $p.ProcessId) }"
ping -n 4 127.0.0.1 >nul
