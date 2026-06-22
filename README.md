# V2X Communication System

> **Software-only Vehicle-to-Everything (V2X) safety platform.** Real-time collision detection, live vehicle tracking, and instant driver alerts — running entirely on existing smartphones and cloud infrastructure.

---

## System Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                    V2X Communication System                          │
│                                                                      │
│  ┌──────────────┐   MQTT telemetry/#    ┌──────────────────────┐   │
│  │  Module 05   │ ─────────────────────▶│    Module 01         │   │
│  │  Simulator   │                       │  MQTT Broker + WS    │   │
│  └──────────────┘                       │  Bridge (1883/8080)   │   │
│  ┌──────────────┐   MQTT telemetry/#    └───────┬──────────────┘   │
│  │  Module 03   │ ─────────────────────────────▶│                  │
│  │  User App    │◀── WebSocket alerts ──────────┤                  │
│  │  (port 5000) │                               │ subscribes       │
│  └──────────────┘                       ┌───────▼──────────────┐   │
│  ┌──────────────┐                       │    Module 02         │   │
│  │  Module 04   │◀── REST + WebSocket ──│  Risk Engine         │   │
│  │  Dashboard   │                       │  (port 4000)         │   │
│  │  (port 3000) │                       └──────────────────────┘   │
│  └──────────────┘                                                    │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Modules

| # | Module | Role | Port |
|---|--------|------|------|
| 01 | **Telemetry Core** | MQTT broker, JWT auth, schema validation, WebSocket bridge | 1883 / 8080 |
| 02 | **Risk Engine** | Kinematic collision prediction, alert generation, analytics API | 4000 |
| 03 | **User App** ★ | Landing page, live user app, REST API gateway, GPS publishing | 5000 |
| 04 | **Ops Dashboard** | Operator fleet monitor, alert feed, risk analytics | 3000 |
| 05 | **Simulator** | Physics-based scenario runner (head-on, lane-merge, etc.) | CLI |

---

## Quick Start

### Option A — One-click (Windows)
```bat
double-click start-all.bat
```

### Option B — Manual (5 terminals)

```bash
# Terminal 1 — MQTT Broker (start first!)
cd module-01-telemetry && npm start

# Terminal 2 — Risk Engine
cd module-02-risk-engine && npm start

# Terminal 3 — User App & API Gateway
cd module-03-user-app && npm start

# Terminal 4 — Ops Dashboard
cd module-04-dashboard && npm start

# Terminal 5 — Run a simulator scenario
cd module-05-simulator && npm start
```

### Open in Browser
| URL | What you see |
|-----|-------------|
| `http://localhost:5000` | 🌐 Public landing page |
| `http://localhost:5000/app` | 📱 Live user app (register your vehicle) |
| `http://localhost:3000` | 🖥️ Operator dashboard |
| `http://localhost:4000/api/stats` | 📊 Risk engine analytics JSON |
| `http://localhost:5000/api/health` | ✅ Health check |

---

## First Run Checklist

1. **Install dependencies** in each module:
   ```bash
   cd module-01-telemetry   && npm install
   cd module-02-risk-engine && npm install
   cd module-03-user-app    && npm install
   cd module-04-dashboard   && npm install
   cd module-05-simulator   && npm install
   ```

2. **Start modules** in order (01 → 02 → 03 → 04)

3. **Open** `http://localhost:5000/app`

4. **Register** a vehicle ID (e.g. `MY001`), grant GPS permission (or use demo mode)

5. **Watch** your vehicle appear on the map alongside mock vehicles from Module 01

6. **Run simulator** in Terminal 5 — watch collision alerts appear on the user app in real time

---

## Architecture Details

### Data Flow
1. **Telemetry Upload** — Vehicles (mock or real browser) publish JSON telemetry to `telemetry/vehicle/{id}` on the MQTT broker at 1 Hz
2. **Risk Processing** — Module 02 subscribes, evaluates kinematic pairs, publishes alerts to `alerts/vehicle/{id}` if risk ≥ 0.4
3. **Alert Delivery** — Module 01's WS bridge and Module 03's WS gateway fan alerts to all browser clients in < 200ms
4. **Display** — Dashboard (Module 04) and User App (Module 03) render vehicle positions and alert feeds in real time

### Communication Protocols
| Protocol | Used For |
|----------|---------|
| **MQTT** (Aedes broker) | Vehicle telemetry ingestion, alert publication |
| **WebSocket** (ws library) | Real-time push to browser clients |
| **REST / HTTP** | Vehicle registration, analytics API, telemetry HTTP ingestion |
| **JWT** | Per-vehicle authentication on every MQTT connection |

### Security
- Every MQTT client must authenticate with a JWT signed by `JWT_SECRET`
- Schema validation rejects malformed telemetry at the broker level
- Vehicle IDs are validated against a strict regex pattern
- CORS configured; production deployments should use TLS

---

## Environment Variables

All modules share the same `JWT_SECRET` — keep it consistent across `.env` files.

| Module | Key Variables |
|--------|--------------|
| Module 01 | `MQTT_BROKER_PORT`, `WS_BRIDGE_PORT`, `JWT_SECRET` |
| Module 02 | `MQTT_BROKER_HOST`, `PROXIMITY_THRESHOLD_M`, `PREDICTION_HORIZON_S` |
| Module 03 | `PORT`, `MQTT_BROKER_HOST`, `JWT_SECRET` |
| Module 04 | `DASHBOARD_PORT`, `WS_BRIDGE_URL`, `RISK_ENGINE_API_URL` |
| Module 05 | `MQTT_BROKER_HOST`, `SIM_SPEED` |

---

## API Reference

### Module 03 REST API (`http://localhost:5000/api`)

```
POST /api/vehicles/register   Body: { vehicle_id, name?, type? }
                               Returns: { vehicle_id, token, expires_in }

GET  /api/vehicles             Returns: { [id]: telemetryState }
GET  /api/vehicles/:id         Returns: telemetryState or 404
GET  /api/alerts?limit=N       Returns: alert[]
GET  /api/stats                Returns: { connected, activeVehicles, totalAlerts, ... }
POST /api/telemetry            Headers: Authorization: Bearer <token>
                               Body: { location: { lat, lon }, speed, heading }
GET  /api/health               Returns: { status: 'ok', mqtt, uptime }
```

### Telemetry Schema
```json
{
  "vehicle_id": "MY001",
  "timestamp":  "2026-04-28T00:00:00Z",
  "location":   { "lat": 28.6315, "lon": 77.2167 },
  "speed":      45.5,
  "heading":    87.3,
  "acceleration": 0.0
}
```

### Alert Schema
```json
{
  "alert_id":          "a1b2c3d4",
  "type":              "COLLISION_WARNING",
  "severity":          "critical",
  "target_vehicle_id": "MY001",
  "peer_vehicle_id":   "VH002",
  "risk_score":        0.95,
  "ttc":               2.3,
  "details":           "Collision predicted in 2.3s at 15m separation",
  "timestamp":         "2026-04-28T00:00:02Z"
}
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| MQTT Broker | [Aedes](https://github.com/moscajs/aedes) (Node.js in-process) |
| Messaging | [MQTT.js](https://github.com/mqttjs/MQTT.js) |
| HTTP Server | [Express.js](https://expressjs.com/) |
| WebSocket | [ws](https://github.com/websockets/ws) |
| Authentication | [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) |
| Map Rendering | [Leaflet.js](https://leafletjs.com/) + CartoDB Dark tiles |
| Schema Validation | [Ajv](https://ajv.js.org/) |
| Logging | [Winston](https://github.com/winstonjs/winston) |

---

*V2X Communication System — Module 03 completes the full end-to-end pipeline from vehicle registration to real-time collision alerts in the browser.*
