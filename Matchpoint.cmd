@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 or later is required.
  pause
  exit /b 1
)
if not exist node_modules\.bin\vite.cmd goto install
if exist node_modules\@laihoe\demoparser2\index.js goto build
:install
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto error
:build
call npm run build
if errorlevel 1 goto error
echo Starting MATCHPOINT for your PC and private LAN.
call npm run lan
if errorlevel 1 goto error
exit /b 0
:error
echo Check the output above. If port 4173 is already in use, open http://127.0.0.1:4173/
pause
exit /b 1
