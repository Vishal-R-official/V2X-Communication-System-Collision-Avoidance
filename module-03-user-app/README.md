# V2X Module 03 — User App & API Gateway

## Overview

**Module 03** is the user-facing web application and API gateway for the V2X Safety System.

| Feature | Detail |
|---|---|
| Port | `5000` |
| Landing page | `http://localhost:5000/` |
| Live app | `http://localhost:5000/app` |
| REST API | `http://localhost:5000/api` |
| WebSocket | `ws://localhost:5000/ws` |

## Architecture Role

```
Vehicles / Simulator  →  Module 01 MQTT Broker  →  Module 02 Risk Engine
                                   ↕ (subscribe)
                         Module 03 MQTT Bridge
                                   ↕ (WebSocket)
                         Browser Clients (this module's frontend)
```

Module 03 subscribes internally to Module 01's MQTT broker (`telemetry/#`, `alerts/#`), caches vehicle states, and fans out updates to all connected browser WebSocket clients in real time.

## Features

### User-Facing App (`/app`)
- **Vehicle Registration** — Enter a vehicle ID, get a JWT token
- **Real GPS Publishing** — Browser geolocation API publishes your real position to the V2X network every second
- **Simulated GPS** — If GPS is denied, the app runs in demo mode with realistic simulated movement
- **Live Map** — Dark Leaflet map with animated vehicle icons, heading arrows, and movement trails
- **Alert Feed** — All collision alerts shown in real time with severity color-coding
- **Sound Alerts** — Audio beep on collision warnings (Web Audio API)
- **Critical Banner** — Full-width red banner for CRITICAL alerts on your vehicle

### Landing Page (`/`)
- Animated network graph in hero section
- System architecture diagram
- Module overview with port references
- Quickstart code snippets
- Live stats polled from `/api/stats`

### REST API (`/api`)
| Endpoint | Method | Description |
|---|---|---|
| `/api/vehicles/register` | POST | Register vehicle, receive JWT |
| `/api/vehicles` | GET | List all active vehicles |
| `/api/vehicles/:id` | GET | Get one vehicle state |
| `/api/alerts` | GET | Recent alerts (query: `?limit=N`) |
| `/api/stats` | GET | System statistics |
| `/api/telemetry` | POST | HTTP telemetry ingestion (Bearer JWT) |
| `/api/health` | GET | Health check |

## Setup & Run

```bash
# Install dependencies
cd module-03-user-app
npm install

# Start (requires Module 01 to be running for live data)
npm start

# Development mode (auto-restart)
npm run dev
```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5000` | HTTP server port |
| `MQTT_BROKER_HOST` | `127.0.0.1` | Module 01 broker host |
| `MQTT_BROKER_PORT` | `1883` | Module 01 broker port |
| `JWT_SECRET` | (see `.env`) | Must match Module 01 & 02 |
| `JWT_EXPIRES_IN` | `24h` | Token lifetime |
| `STALE_VEHICLE_MS` | `10000` | Offline timeout per vehicle |

## Full System Startup Order

```
Terminal 1:  cd module-01-telemetry    && npm start   # Port 1883 + 8080
Terminal 2:  cd module-02-risk-engine  && npm start   # Port 4000
Terminal 3:  cd module-03-user-app     && npm start   # Port 5000 ← this module
Terminal 4:  cd module-04-dashboard    && npm start   # Port 3000
Terminal 5:  cd module-05-simulator    && npm start   # (optional scenario runner)
```
