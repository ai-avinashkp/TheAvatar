@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 goto failed
if not exist "%ProgramFiles%\obs-studio\bin\64bit\obs64.exe" goto failed
node setup-obs.mjs
if errorlevel 1 goto failed
set "ORBIT_OBS=1"
start "Orbit Studio" "%~dp0Start Orbit.cmd"
node setup-obs.mjs --wait
if errorlevel 1 goto failed
tasklist /fi "IMAGENAME eq obs64.exe" | find /i "obs64.exe" >nul
if not errorlevel 1 (
  echo Choose Scene Collection - Orbit Avatar in OBS and start Virtual Camera.
  pause
  exit /b
)
cd /d "%ProgramFiles%\obs-studio\bin\64bit"
if errorlevel 1 goto failed
start "" obs64.exe --collection "Orbit Avatar" --startvirtualcam
exit /b
:failed
echo Could not start Orbit and OBS. Check your installation.
pause
exit /b 1
