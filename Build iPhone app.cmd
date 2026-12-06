@echo off
title DraftMind - build the iPhone app
cd /d "%~dp0"
echo.
echo  DraftMind: build the iPhone app and send it to TestFlight
echo  ---------------------------------------------------------
echo.
echo  You need:
echo    1. A paid Apple Developer account (developer.apple.com/programs)
echo    2. A free Expo account (expo.dev/signup)
echo    3. In app.json, change "bundleIdentifier" to something unique to you,
echo       for example com.yourname.draftmind
echo.
echo  You'll sign in to Apple in this window. Your password goes to Apple, not to the app.
echo.
pause

where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. Opening the download page...
  start https://nodejs.org/en/download
  pause
  exit /b 1
)

call npm install
call npx --yes eas-cli@latest whoami >nul 2>nul
if errorlevel 1 call npx --yes eas-cli@latest login

echo.
echo  Building in Expo's cloud and uploading to TestFlight (about 20-30 minutes).
echo  Answer Y when it offers to set up certificates for you.
echo.
call npx --yes eas-cli@latest build --platform ios --profile production --auto-submit
echo.
echo  When Apple finishes processing (up to an hour), open the TestFlight app
echo  on your iPhone and install DraftMind from there.
echo.
pause
