# V2X Guardian — Complete Setup & Run Guide

## Quick Start (3 terminals)

### Terminal 1 — MQTT Broker (Module 01)
```bash
cd module-01-telemetry
npm install
npm start
```

### Terminal 2 — Risk Engine (Module 02)
```bash
cd module-02-risk-engine
npm install
npm start
```

### Terminal 3 — User App Backend (Module 03)
```bash
cd module-03-user-app
npm install
npm start
# Server: http://localhost:5000
```

### Terminal 4 — React Frontend Dev Server
```bash
cd module-03-user-app/client
npm install        # Installs leaflet, react-leaflet, react-router-dom
npm run dev        # http://localhost:5173
```

> **Open http://localhost:5173 in your browser**

---

## Build for Production (serves from Node)

```bash
cd module-03-user-app/client
npm run build      # Output → module-03-user-app/public/
```

Then just `npm start` in `module-03-user-app/` and open `http://localhost:5000`

---

## Pages & Features

| Page | Route | Key Features |
|------|-------|-------------|
| Splash Screen | Auto | Boot animation, scan beam, progress bar |
| **HUD** | `/hud` | Live Leaflet map, speedometer, simulation panel |
| Alert History | `/alerts` | 4 filter tabs, search, severity badges |
| Driving Logs | `/logs` | Session list, trip stats, safety score |
| Settings | `/settings` | Toggles, radius slider, system status |
| Profile | `/profile` | Vehicle registration, stats, logout |

---

## Running Simulations from the App

1. Open the app at `http://localhost:5173`
2. On the HUD page, tap **"SIMULATION SCENARIOS"** to expand the panel
3. Click **RUN** on any scenario:
   - **Head-On Collision** — Watch two vehicles converge → RED alert pops up
   - **T-Intersection** — 90° converging vehicles → RED collision alert
   - **Dangerous Lane Merge** — Highway + ramp → ORANGE lane warning
4. Watch the map — vehicle markers appear and move in real-time
5. When alert triggers, the full-screen modal appears automatically

> ⚠️ Simulations require Module 01 (MQTT broker) and Module 02 (risk engine) running

---

## Alert Pop-ups

Alerts fire automatically via WebSocket when the risk engine detects threats:

| Alert Type | Visual | Trigger |
|-----------|--------|---------|
| Collision Warning | 🔴 Red full-screen flash | `collision_warning` MQTT message |
| Emergency Vehicle | 🟡 Amber border overlay | `emergency_vehicle` / `ambulance` |
| Lane Change | 🟠 Orange overlay | `lane_change_warning` |
| Aggressive Driver | 🟠 Orange overlay | `aggressive_driver` |

---

## Environment Variables

### module-03-user-app/.env
```
PORT=5000
MQTT_BROKER_HOST=127.0.0.1
MQTT_BROKER_PORT=1883
JWT_SECRET=your_32_char_secret_here_change_me!
JWT_EXPIRES_IN=24h
STALE_VEHICLE_MS=10000
```

---

## GitHub Push Checklist

```bash
# From project root
git add .
git status           # Verify .env files are NOT listed
git commit -m "feat: V2X Guardian v2 — React app with Leaflet maps and simulation panel"
git push origin main
```

**Verify these are excluded from git:**
- `**/node_modules/`
- `**/.env`
- `module-03-user-app/public/` (build output)
