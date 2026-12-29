@echo off
setlocal
cd /d "%~dp0"
set "PORT=4273"
set "MAD_DATA=%~dp0data"
set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%RUNTIME%" set "RUNTIME=node.exe"
"%RUNTIME%" -e "require('node:sqlite')" >nul 2>&1
if errorlevel 1 (
 echo This app needs Node.js 24 or newer. https://nodejs.org/
 pause
 exit /b 1
)
echo Keep this window open while using Mad Movie Maker.
echo Press Ctrl+C to exit.
"%RUNTIME%" server.mjs --open
if errorlevel 1 pause
