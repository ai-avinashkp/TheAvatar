@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 goto failed
if not exist node_modules\three\package.json (
  call npm ci --ignore-scripts
  if errorlevel 1 goto failed
)
if not exist assets\face.task goto models
if exist assets\pose.task goto launch
:models
node download.mjs
if errorlevel 1 goto failed
:launch
set PORT=5173
if "%ORBIT_OBS%"=="1" (
  node server.mjs --open --obs
) else (
  node server.mjs --open
)
if not errorlevel 1 exit /b 0
:failed
echo Orbit could not start. Check the error above.
pause
exit /b 1
