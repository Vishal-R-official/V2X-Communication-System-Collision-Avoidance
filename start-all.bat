@echo off
SETLOCAL EnableDelayedExpansion

REM ── V2X Guardian — Unified Orchestrator ─────────────────────────────────────
REM This script builds the frontend and starts all necessary modules.
REM ────────────────────────────────────────────────────────────────────────────

echo ════════════════════════════════════════════════════════════
echo   V2X Guardian - Unified Startup Sequence
echo ════════════════════════════════════════════════════════════
echo.

REM ── Step 0: Port Cleanup ──────────────────────────────────────────────────
echo [0/7] Checking for port conflicts (1883, 3000, 4000, 5000, 5173, 8080)...
for %%p in (1883 3000 4000 5000 5173 8080) do (
    for /f "tokens=5" %%a in ('netstat -aon ^| findstr :%%p ^| findstr LISTENING') do (
        echo   ! Killing process %%a using port %%p...
        taskkill /F /PID %%a >nul 2>&1
    )
)
echo.

REM ── Step 1: Build Frontend ────────────────────────────────────────────────
echo [1/7] Building Frontend PWA...
cd module-03-user-app\client
call npm install
call npm run build
cd ..\..
echo.

REM ── Step 2: Telemetry Core (MQTT Broker) ──────────────────────────────────
echo [2/7] Starting Module 01 - Telemetry Core...
start "V2X M01 Telemetry" cmd /k "cd module-01-telemetry && npm start"
timeout /t 2 /nobreak >nul

REM ── Step 3: Risk Engine (Collision Prediction) ────────────────────────────
echo [3/7] Starting Module 02 - Risk Engine...
start "V2X M02 Risk Engine" cmd /k "cd module-02-risk-engine && npm start"
timeout /t 2 /nobreak >nul

REM ── Step 4: User App Backend (API/WS Proxy & Static File Server) ──────────
echo [4/7] Starting Module 03 - Backend...
start "V2X M03 Backend" cmd /k "cd module-03-user-app && npm start"
timeout /t 2 /nobreak >nul

REM ── Step 5: User App Frontend Client Dev Server ───────────────────────────
echo [5/7] Starting Module 03 - Frontend Client Dev Server...
start "V2X M03 Frontend Client" cmd /k "cd module-03-user-app\client && npm run dev"
timeout /t 2 /nobreak >nul

REM ── Step 6: Dashboard ─────────────────────────────────────────────────────
echo [6/7] Starting Module 04 - Dashboard...
start "V2X M04 Dashboard" cmd /k "cd module-04-dashboard && npm start"
timeout /t 2 /nobreak >nul

REM ── Step 7: Simulator ─────────────────────────────────────────────────────
echo [7/7] Starting Module 05 - Simulator...
start "V2X M05 Simulator" cmd /k "cd module-05-simulator && npm start"

echo.
echo ════════════════════════════════════════════════════════════
echo   SYSTEM INITIALIZED SUCCESSFULLY (6 MODULES RUNNING)
echo ════════════════════════════════════════════════════════════
echo.
echo   - User App HUD (Prod mode via Backend): http://localhost:5000
echo   - User App HUD (Dev mode via Vite):   http://localhost:5173
echo   - Operational Dashboard:               http://localhost:3000
echo   - Risk Engine API Stats:              http://localhost:4000/api/stats
echo   - Simulator CLI:                      (Interactive menu in Simulator terminal)
echo.
echo   NOTE: Open http://localhost:5000 or http://localhost:5173 in your browser.
echo.
pause
