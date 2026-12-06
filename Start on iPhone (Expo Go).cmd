@echo off
title DraftMind - Expo Go
cd /d "%~dp0"
echo.
echo  DraftMind: open the app on your phone with Expo Go
echo  --------------------------------------------------
echo  1. Install "Expo Go" from the App Store on your iPhone.
echo  2. Keep this window open while you use the app.
echo  3. Scan the QR code below with your iPhone camera,
echo     or open the exp:// link on your phone.
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. Opening the download page...
  echo  Install the "LTS" version, then double-click this file again.
  start https://nodejs.org/en/download
  pause
  exit /b 1
)
if not exist node_modules (
  echo  Installing packages, first time only, a few minutes...
  call npm install
)
echo  Checking your Expo sign-in (use the same account as the Expo Go app)...
call npx expo whoami >nul 2>nul
if errorlevel 1 call npx expo login
call npx expo start --tunnel ngrok
pause
