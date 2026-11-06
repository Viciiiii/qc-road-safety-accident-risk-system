@echo off
rem Runs the whole app in production mode: the API also serves the built frontend,
rem so everything is on one address (http://localhost:8000 by default).
rem If the server ever stops (a crash, an error), it starts again after 5 seconds.
rem Close this window, or press Ctrl+C and answer Y, to stop it.
rem
rem   start.bat                    only this computer can open the app, on port 8000
rem   start.bat 0.0.0.0            other computers on the network can open it too
rem   start.bat 0.0.0.0 8080       ... on another port
setlocal
set "HOST=%~1"
set "PORT=%~2"
if "%HOST%"=="" set HOST=127.0.0.1
if "%PORT%"=="" set PORT=8000
cd /d "%~dp0..\backend" || goto fail

if not exist "venv\Scripts\python.exe" (
  echo No venv in backend. Set up the backend first ^(see README, Getting started^).
  goto fail
)
if not exist ".env" (
  echo No backend\.env. Copy .env.example to .env and fill in the database password first.
  goto fail
)
if not exist "..\frontend\dist\index.html" (
  echo The frontend isn't built yet. Run deploy\build.bat first.
  goto fail
)

:run
echo [%date% %time%] Starting QC Road Safety on http://%HOST%:%PORT%
venv\Scripts\python.exe -m uvicorn app.main:app --host %HOST% --port %PORT% --workers 1
echo [%date% %time%] The server stopped. Starting again in 5 seconds (close this window to stop).
rem ping waits about 5 seconds; unlike timeout, it also works when started by Task Scheduler.
ping -n 6 127.0.0.1 >nul
goto run

:fail
pause
exit /b 1
