# PRD-01: Adaptive Telemetry & Battery Optimization

## Overview
**Project:** V2X Shield — Software-only Vehicle-to-Everything Safety System  
**Module:** Telemetry Engine  
**Priority:** P0 (Critical — affects all users, all platforms)  
**Estimated Effort:** 3–4 weeks (1 backend engineer + 1 mobile engineer)

---

## Problem Statement

The current telemetry design publishes GPS + speed + heading data at a **fixed interval (every 1 second)** regardless of vehicle state. This causes:

- Continuous GPS lock + cellular radio activity draining battery in 2–3 hours
- Unnecessary server load from stationary or slow-moving vehicles
- Poor user retention due to battery complaints

---

## Goals

- Reduce battery consumption by **≥50%** compared to fixed 1Hz publishing
- Maintain safety-critical data freshness (≤500ms staleness when vehicle is moving at speed)
- Keep server-side message volume low without sacrificing alert accuracy

---

## Non-Goals

- OBD-II or CAN bus integration (separate PRD)
- Hardware sensor changes
- Server-side algorithm changes (this PRD is client-only)

---

## Functional Requirements

### FR-01: Speed-Based Adaptive Sampling

| Vehicle State | Speed Threshold | Publish Interval | Rationale |
|---|---|---|---|
| Stationary | < 5 km/h | Every 30 seconds | No collision risk when parked |
| Slow moving | 5–30 km/h | Every 5 seconds | Parking lot / residential streets |
| Normal driving | 30–80 km/h | Every 1–2 seconds | Standard road risk |
| High speed | > 80 km/h | Every 0.5–1 second | Highway collision windows are short |

### FR-02: Event-Triggered Publishing

Beyond interval-based publishing, **immediately** publish a telemetry packet when:
- Sudden deceleration detected (delta speed > 15 km/h within 1 second via IMU)
- Heading change > 30° within 1 second (sharp turn)
- Speed crosses a threshold boundary (state transition)
- App comes to foreground after background

### FR-03: Platform-Specific Location APIs

**Android:**
- Use `FusedLocationProviderClient` with `LocationRequest` priority set to `PRIORITY_HIGH_ACCURACY` only when speed > 30 km/h
- Drop to `PRIORITY_BALANCED_POWER_ACCURACY` for slow/stationary states
- Use `setSmallestDisplacement(10f)` to suppress updates when not moving

**iOS:**
- Use `CLLocationManager` with `desiredAccuracy` = `kCLLocationAccuracyBestForNavigation` only at speed
- Switch to `kCLLocationAccuracyHundredMeters` when stationary
- Use `startMonitoringSignificantLocationChanges()` as the wake trigger when app is backgrounded and stationary

### FR-04: Battery Saver Mode

When device battery < 20%:
- Cap publish frequency at 1 update per 5 seconds regardless of speed
- Show a non-blocking banner: *"Battery saver mode active — reduced update frequency"*
- Do NOT disable alert receiving (only sending is throttled)

### FR-05: Telemetry Payload Compression

- Add optional `delta` mode: if position hasn't changed by > 5 meters AND speed hasn't changed by > 2 km/h since last publish, skip the publish entirely (send heartbeat only every 30s to keep connection alive)
- Use binary MessagePack or Protocol Buffers for payload serialization on high-frequency paths (>1Hz) to reduce payload size vs JSON

---

## Non-Functional Requirements

- Publishing overhead (CPU) must not exceed 3% average on a mid-range Android device (Snapdragon 680 class)
- Battery impact: ≤ 8% per hour of active driving (benchmark on iPhone 13 / Pixel 6)
- No telemetry must be dropped silently — use local queue with retry if network unavailable

---

## Data / Schema Changes

Add to telemetry payload:
```json
{
  "vehicle_id": "veh123",
  "timestamp": "2026-05-10T10:00:00Z",
  "location": { "lat": 12.9716, "lon": 80.2444 },
  "speed": 55.0,
  "heading": 87.5,
  "publish_mode": "adaptive_1hz",
  "battery_level": 82,
  "trigger": "interval"
}
```

`trigger` values: `"interval"` | `"deceleration"` | `"sharp_turn"` | `"speed_threshold_cross"` | `"foreground"`

---

## Acceptance Criteria

- [ ] App publishes at correct frequency for each speed band (verified via server-side log timestamps)
- [ ] Event-triggered publish fires within 200ms of the triggering event
- [ ] Battery drain in 1-hour simulated highway drive ≤ 8% on reference devices
- [ ] No alert is missed during state transitions (e.g., going from stationary to 80 km/h)
- [ ] Battery saver mode activates correctly at 20% threshold
- [ ] Unit tests cover all 5 speed state transitions

---

## Open Questions

1. Should we allow users to override adaptive mode and force 1Hz manually (power user setting)?
2. Do we log `publish_mode` server-side for analytics?
3. What's the minimum acceptable GPS accuracy (meters) for safe collision detection at highway speeds?

---

## Dependencies

- PRD-02 (Offline Fallback) — local queue used by this module feeds into offline buffer
- PRD-05 (Crash Detection) — deceleration trigger in FR-02 feeds crash detection logic
