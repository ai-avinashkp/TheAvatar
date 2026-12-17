@echo off
cd /d "%~dp0"
node setup-obs.mjs
if errorlevel 1 goto failed
start "Orbit Studio" "%~dp0Start Orbit.cmd"
node --input-type=module -e "for(let n=0;n<90;n++){try{if((await fetch('http://127.0.0.1:5173/obs.html')).ok)process.exit(0)}catch{}await new Promise(r=>setTimeout(r,1000))}process.exit(1)"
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
