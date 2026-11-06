@echo off
rem Builds the frontend for production (writes frontend\dist).
rem Run it again after every update to the frontend code, then restart start.bat.
setlocal
cd /d "%~dp0..\frontend" || goto fail
call npm ci || goto fail
call npm run build || goto fail
echo.
echo Built frontend\dist. Now run deploy\start.bat (or restart it if it's already running).
pause
exit /b 0

:fail
echo.
echo The build failed. See the messages above.
pause
exit /b 1
