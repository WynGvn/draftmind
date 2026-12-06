@echo off
title DraftMind - build the Android app
cd /d "%~dp0"
echo.
echo  DraftMind: build an Android app you can install on your phone
echo  ------------------------------------------------------------
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. Opening the download page...
  echo  Install the "LTS" version, then double-click this file again.
  start https://nodejs.org/en/download
  pause
  exit /b 1
)

echo  Step 1 of 3: installing the app's packages (first time takes a few minutes)...
call npm install
if errorlevel 1 (
  echo  Package install failed. Check your internet connection and try again.
  pause
  exit /b 1
)

echo.
echo  Step 2 of 3: sign in to your free Expo account.
echo  No account yet? Create one at https://expo.dev/signup first.
echo.
call npx --yes eas-cli@latest whoami >nul 2>nul
if errorlevel 1 call npx --yes eas-cli@latest login
if errorlevel 1 (
  echo  Sign-in failed. Double-click this file to try again.
  pause
  exit /b 1
)

echo.
echo  Step 3 of 3: building in Expo's cloud (about 10-20 minutes).
echo  If it asks to create a project or generate a keystore, press Y and Enter.
echo.
call npx --yes eas-cli@latest build --platform android --profile preview
echo.
echo  When it finishes, it shows a link and a QR code.
echo  Open that link on your Android phone and install the app.
echo  (Android may ask you to allow installs from your browser - allow it.)
echo.
pause
