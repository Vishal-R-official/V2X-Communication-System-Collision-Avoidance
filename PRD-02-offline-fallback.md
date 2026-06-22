# PRD-02: Offline & Low-Connectivity Fallback

## Overview
**Project:** V2X Shield — Software-only Vehicle-to-Everything Safety System  
**Module:** Connectivity Resilience  
**Priority:** P0 (Critical — tunnels, rural areas, outages are common)  
**Estimated Effort:** 3–4 weeks (1 backend engineer + 1 mobile engineer)

---

## Problem Statement

The current architecture is **entirely cloud-dependent**. If the server is unreachable (tunnel, dead zone, outage), the app goes completely silent — no alerts, no data. For a safety-critical app, this is unacceptable.

---

## Goals

- Keep basic vehicle-to-vehicle alerts working **without internet** for vehicles within ~100m of each other
- Queue telemetry locally when offline and flush to server when connectivity resumes
- Provide user-facing status indicator for connectivity state
- Support multi-region cloud failover for server-side resilience

---

## Non-Goals

- DSRC / dedicated short-range radio hardware (out of scope for software-only product)
- Full offline maps (separate PRD)
- Cross-manufacturer vehicle protocol integration

---

## Functional Requirements

### FR-01: Local Telemetry Queue

When the cloud connection is unavailable:
- Buffer outgoing telemetry packets in a local queue (SQLite or Room DB on Android / Core Data on iOS)
- Max queue size: 500 packets (~5 minutes of 1Hz data)
- On reconnect: flush queue to server in chronological order, then resume live publishing
- If queue is full: drop oldest packets (FIFO eviction), log a warning

### FR-02: Peer-to-Peer Nearby Alert via Bluetooth / Wi-Fi Direct

When cloud is unreachable AND another V2X Shield user is within range:

**Android:**
- Use **Wi-Fi Direct (P2P)** or **Bluetooth LE Advertising** to broadcast minimal beacon:
  ```
  { vehicle_id_hash, lat, lon, speed, heading, timestamp }
  ```
- Beacon broadcast interval: every 500ms
- Discovery: scan for other V2X beacons every 1 second
- Range: ~30–100m (Bluetooth LE), ~100–200m (Wi-Fi Direct)

**iOS:**
- Use **CoreBluetooth** peripheral/central mode for beacon broadcast + discovery
- Use **MultipeerConnectivity** framework for higher-bandwidth nearby data exchange

**Collision detection in P2P mode:**
- Run the same kinematic risk engine locally (see PRD-06) using peer beacon data
- Trigger local alerts (audio + visual) without server involvement

### FR-03: Connectivity State Indicator

Show a persistent but non-intrusive status pill at top of screen:

| State | Indicator | Color |
|---|---|---|
| Cloud connected | "Live" | Green |
| Cloud reconnecting | "Reconnecting…" | Amber |
| Offline — P2P active | "Nearby only" | Orange |
| Offline — no peers | "No coverage" | Red |

Auto-hide the indicator when in "Live" state for 5+ seconds to avoid distraction.

### FR-04: Server-Side Multi-Region Failover

- Deploy backend to **minimum 2 regions** (e.g., AWS ap-south-1 for India + us-east-1 fallback)
- Client maintains **ordered list of broker endpoints**; on connection failure, rotate to next endpoint within 3 seconds
- Use **AWS Route 53 latency-based routing** or **Azure Traffic Manager** to auto-route to nearest region
- Health check endpoint: `GET /health` — returns 200 if region is serving; client pings every 30 seconds

### FR-05: Graceful Degradation UX

When fully offline (no cloud, no peers):
- Show a non-blocking bottom sheet: *"No network. Alerts paused. Drive carefully."*
- Keep map visible with last-known positions of nearby vehicles (stale data clearly marked with timestamp)
- Do NOT crash or white-screen

---

## Non-Functional Requirements

- P2P beacon latency (device A to device B alert): ≤ 300ms end-to-end
- Local queue flush on reconnect: complete within 10 seconds for a 500-packet backlog
- Failover to secondary cloud region: ≤ 5 seconds from primary failure detection
- P2P mode must NOT significantly increase battery drain (target: ≤ 3% extra per hour)

---

## Data / Schema Changes

Add connection metadata to telemetry packet:
```json
{
  "...(existing fields)...",
  "connection_mode": "cloud",
  "queued_offline": false,
  "original_timestamp": "2026-05-10T10:00:00Z"
}
```

`connection_mode`: `"cloud"` | `"p2p_ble"` | `"p2p_wifi_direct"`  
`queued_offline`: `true` if this packet was buffered and flushed later

---

## Acceptance Criteria

- [ ] App queues telemetry when offline; flushes correctly on reconnect (verified by server-side ingestion log)
- [ ] P2P collision alert fires between two test devices without any internet connection
- [ ] Connectivity indicator reflects actual state within 2 seconds of state change
- [ ] Failover to secondary cloud endpoint completes within 5 seconds
- [ ] No crash or white-screen when app is fully offline for 30+ minutes
- [ ] Stale peer data on map is clearly timestamped / visually degraded

---

## Open Questions

1. Do iOS background BLE restrictions prevent continuous scanning? Need to benchmark CoreBluetooth battery impact.
2. Should P2P peer data be stored server-side (for audit/analytics) or remain ephemeral?
3. Legal question: does broadcasting vehicle location over BLE (even hashed) require GDPR consent notice?

---

## Dependencies

- PRD-01 (Adaptive Telemetry) — local queue in FR-01 uses the same buffer layer
- PRD-06 (Risk Engine) — local collision detection in P2P mode runs the same algorithm
- PRD-07 (Security & Privacy) — P2P beacon must use pseudonymous IDs, not raw vehicle_id
