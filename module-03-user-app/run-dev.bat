@echo off
echo ════════════════════════════════════════════════════════════
echo   V2X Guardian - Development Launcher (5173 + 5000)
echo ════════════════════════════════════════════════════════════
echo.

REM 1. Start Backend in a new window
echo [1/2] Starting Backend API on http://localhost:5000...
start "V2X Backend" cmd /k "npm start"

timeout /t 3 /nobreak >nul

REM 2. Start Frontend Dev Server in a new window
echo [2/2] Starting Vite Dev Server on http://localhost:5173...
cd client
start "V2X Frontend" cmd /k "npm run dev -- --port 5173"

echo.
echo ------------------------------------------------------------
echo   READY! 
echo   - App:     http://localhost:5173
echo   - Backend: http://localhost:5000
echo ------------------------------------------------------------
echo.
pause
