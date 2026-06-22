# V2X Module 04 — Real-Time Operational Dashboard

## Overview

A browser-based ops-center dashboard that provides a live, unified view of the
entire V2X system. It connects directly to **Module 01** (WebSocket bridge) for
live telemetry and alerts, and polls **Module 02** (Risk Engine REST API) for
analytics.

```
Module 01 MQTT Broker ──► WS Bridge :8080 ──► Dashboard WS Client
                                                       │
Module 02 Risk Engine REST API :4000 ◄── /proxy/* ◄───┘
```

## Architecture

```
module-04-dashboard/
├── server.js              # Express: serves public/ + proxies /proxy → Module 02
├── .env                   # Runtime config (ports, URLs)
├── .env.example           # Example config
└── public/
    ├── index.html         # Dashboard shell — all panels wired here
    ├── css/
    │   └── dashboard.css  # Dark glassmorphic design system
    └── js/
        ├── app.js         # Main orchestrator — wires all modules
        ├── ws-client.js   # WebSocket client with auto-reconnect + rate tracking
        ├── api-client.js  # REST API poller for Module 02 analytics
        ├── map-renderer.js# Leaflet map — vehicle markers, trails, alert zones
        └── charts.js      # Zero-dependency canvas charts (bar + sparkline)
```

## Dashboard Panels

| Panel | Data Source | Description |
|---|---|---|
| **Fleet Monitor** | WS telemetry | All active vehicles with live speed/heading/lat |
| **Live Telemetry** | WS telemetry | Scrolling real-time telemetry log, pauseable |
| **Map** | WS telemetry + alerts | Leaflet map with heading arrows, trails, alert zones |
| **Alert Feed** | WS alerts | Real-time alerts from Module 02 risk engine |
| **Risk Analytics** | Module 02 REST API | KPI cards, type distribution bar chart, risk sparkline |
| **Incident Log** | Module 02 REST API | Full history of all generated alerts |

## Prerequisites

All three upstream modules must be running:

| Module | Start Command | Port |
|---|---|---|
| Module 01 — Telemetry Core | `node index.js` | MQTT :1883, WS :8080 |
| Module 02 — Risk Engine | `node index.js` | REST API :4000 |
| Module 05 — Simulator (optional) | `node index.js` | — |

## Quick Start

```bash
# 1. Install dependencies (once)
npm install

# 2. Start the dashboard
npm start

# 3. Open in browser
# http://localhost:3000
```

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `DASHBOARD_PORT` | `3000` | Port the dashboard server listens on |
| `WS_BRIDGE_URL` | `ws://127.0.0.1:8080` | Module 01 WebSocket bridge URL |
| `RISK_ENGINE_API_URL` | `http://127.0.0.1:4000` | Module 02 Risk Engine REST API |

## Running the Full System (4 terminals)

```bash
# Terminal 1 — Module 01: Telemetry Core + MQTT Broker
cd module-01-telemetry && node index.js

# Terminal 2 — Module 02: Risk Engine
cd module-02-risk-engine && node index.js

# Terminal 3 — Module 05: Simulator (optional, generates test scenarios)
cd module-05-simulator && node index.js --scenario=head-on

# Terminal 4 — Module 04: Dashboard
cd module-04-dashboard && node index.js
# Open http://localhost:3000
```

## WebSocket Protocol

The dashboard connects to Module 01's WS bridge and receives:

```json
// Telemetry message
{ "type": "telemetry", "topic": "telemetry/vehicle/VH001", "payload": { ... }, "ts": "..." }

// Alert message  
{ "type": "alert", "topic": "alerts/vehicle/VH001", "payload": { ... }, "ts": "..." }
```

## REST API (via proxy)

The dashboard proxies these Module 02 endpoints:

```
GET /proxy/api/stats    → Engine stats (uptime, pairs evaluated, alerts)
GET /proxy/api/alerts   → Alert history (up to 100 records)
```

## Connection Integration Map

```
┌─────────────────────────────────────────────────────────────────┐
│                     Module 04 Dashboard                         │
│                                                                 │
│  ┌──────────┐  WS ws://127.0.0.1:8080  ┌───────────────────┐  │
│  │ WsClient │ ◄────────────────────── │ Module 01 WsBridge │  │
│  └──────────┘                          └───────────────────┘  │
│       │  telemetry + alerts                      ▲             │
│       ▼                                          │             │
│  ┌──────────────┐                      ┌─────────────────┐    │
│  │ MapRenderer  │                      │  MQTT Broker    │    │
│  │ FleetPanel   │                      │  (Aedes :1883)  │    │
│  │ AlertFeed    │                      └─────────────────┘    │
│  └──────────────┘                                ▲             │
│                                                  │             │
│  ┌──────────┐  HTTP /proxy → :4000   ┌──────────────────────┐ │
│  │ApiClient │ ◄────────────────────── │ Module 02 Risk Engine│ │
│  └──────────┘                         └──────────────────────┘ │
│       │  stats + alert history                                  │
│       ▼                                                         │
│  ┌─────────────────────────────┐                               │
│  │ Analytics Panel + Charts    │                               │
│  │ Incident Log                │                               │
│  └─────────────────────────────┘                               │
└─────────────────────────────────────────────────────────────────┘
```
