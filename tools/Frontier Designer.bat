@echo off
title Frontier Designer
cd /d "%~dp0.."
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 tools\frontier_designer.py
) else (
  python tools\frontier_designer.py
)
pause
