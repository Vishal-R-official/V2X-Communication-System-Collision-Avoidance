@echo off
echo ========================================================
echo V2X Guardian - Frontend Compilation ^& Fixer
echo ========================================================
echo.
echo Step 1: Compiling the React Frontend...
cd "module-03-user-app\client"
call npm run build
cd ..\..
echo.
echo Step 2: Restarting the V2X Project...
echo Please close any existing terminal windows running the project.
pause
call start-all.bat
