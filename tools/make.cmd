@echo off
setlocal
if "%~1"=="" goto usage
if "%~2"=="" goto usage
"%~dp0pack.exe" "%~1" "%~2.axg" || exit /b 1
"%~dp0axiom.exe" "%~2.axg" "%~2.exe" || exit /b 1
echo Built "%~2.exe"
exit /b 0
:usage
echo Usage  make.cmd input.ax output-name
echo Try    make.cmd examples\start.ax MyGame
exit /b 1
