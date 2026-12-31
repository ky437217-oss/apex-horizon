@echo off
title Apex Horizon - Browser Racing Game
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 22 LTS from https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing game dependencies...
  call npm install
  if errorlevel 1 (
    echo Dependency installation failed.
    pause
    exit /b 1
  )
)
echo Starting Apex Horizon...
start "" http://localhost:3000
call npm run dev
pause
