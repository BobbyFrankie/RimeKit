@echo off
chcp 65001 >nul
echo Stopping RimeKit service...
powershell -NoProfile -Command "try { Invoke-WebRequest 'http://127.0.0.1:18080/api/shutdown' -Method POST -UseBasicParsing -TimeoutSec 5 | Out-Null; 'stopped' } catch { 'not running' }"
timeout /t 2 >nul
