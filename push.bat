@echo off
setlocal
chcp 65001 >nul
title iseemath - GitHub
cd /d "%~dp0" || exit /b 1
node.exe "%~dp0scripts\push.cjs"
set "result=%ERRORLEVEL%"
echo.
pause
exit /b %result%
