@echo off
setlocal
cd /d "%~dp0"
if not exist "data\fifth.js" goto setup
if not exist "data\hh.js" goto setup
if not exist "data\tow.js" goto setup
goto launch
:setup
echo Creating local army catalogues. First setup needs Python 3.10+ and internet access.
python prepare.py
if errorlevel 1 (
  echo Setup did not finish. See README.md for manual setup.
  pause
  exit /b 1
)
:launch
start "" "%~dp0index.html"
