@echo off
cd /d "%~dp0"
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
node server.mjs --open
:failed
pause
