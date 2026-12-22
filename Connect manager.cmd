@echo off
cd /d "%~dp0"
"%~dp0runtime\python.exe" "%~dp0app.py" --manager
pause
