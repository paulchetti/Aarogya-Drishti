@echo off
setlocal
cd /d "%~dp0"
if not exist ".medgemma\Scripts\python.exe" (
  echo The local MedGemma environment is missing.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
".medgemma\Scripts\python.exe" ml\start_offline_vision.py
if errorlevel 1 pause
