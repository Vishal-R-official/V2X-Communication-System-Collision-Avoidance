# PRD-06: Collision Risk Engine — Map-Aware & Improved

## Overview
**Project:** V2X Shield — Software-only Vehicle-to-Everything Safety System  
**Module:** Backend — Risk Prediction Engine  
**Priority:** P0 (Core safety logic — accuracy determines life/death value of the app)  
**Estimated Effort:** 4–5 weeks (1 backend/ML engineer)

---

## Problem Statement

The current risk engine uses **simple kinematic path-intersection math**: project each vehicle's position a few seconds ahead using speed + heading, check if paths cross. This produces too many false positives at:

- Intersections (every car crossing an intersection "intersects" with cross-traffic)
- Roundabouts
- Merging lanes on highways
- Parking lot driveways

A 20–30% false-positive rate will cause drivers to disable or uninstall the app within a week.

---

## Goals

- Reduce false-positive alert rate to < 5% in urban environments
- Maintain true-positive detection rate > 90% for genuine collision-path scenarios
- Add road-network context to distinguish "crossing legally at an intersection" from "running a red light"
- Lay groundwork for a future ML-based risk model

---

## Non-Goals

- Pedestrian detection (future PRD)
- Computer vision / camera input
- OBD data integration

---

## Functional Requirements

### FR-01: Road Network Context Layer

Integrate a road network data source to give the risk engine awareness of road topology:

**Recommended:** OpenStreetMap (OSM) via Overpass API or pre-cached vector tiles  
**Alternative:** HERE Maps Roads API, Google Roads API

**Use road context to:**
- Identify if two vehicles are on **crossing roads at a controlled intersection** → reduce risk score (traffic controls exist)
- Identify if one vehicle is **entering a highway at speed** and another is **merging** → increase risk score
- Identify **one-way roads** — head-on is impossible, so reduce risk score
- Identify **roundabouts** — expected crossing paths, reduce score

### FR-02: Intersection Classification

For any two vehicles whose predicted paths intersect:

1. **Query**: Is there a known intersection node within 50m of the intersection point?
2. **Query**: Is this intersection controlled (traffic light / stop sign) per OSM tags?
3. **Classify intersection type:**

| Type | Risk Modifier |
|---|---|
| No intersection node (open road crossing) | ×1.5 (more dangerous) |
| Uncontrolled intersection | ×1.2 |
| Stop-sign controlled | ×1.0 (baseline) |
| Traffic-light controlled | ×0.6 (signal expected to manage flow) |
| Roundabout | ×0.4 (design prevents high-speed crossing) |

Risk score = base_kinematic_score × intersection_modifier

### FR-03: Improved Kinematic Model

Replace current simple linear projection with:

**Constant-Heading-and-Speed (CHAS) model + uncertainty cone:**

```
predicted_position(t) = current_pos + speed × t × heading_vector
uncertainty_radius(t) = base_uncertainty + (t × speed × heading_variance_factor)
```

- `base_uncertainty` = 5 meters (GPS accuracy)
- `heading_variance_factor` = 0.02 (2% uncertainty growth per second per km/h)

Two vehicles collide if their uncertainty cones overlap within the prediction window.

**Prediction window:** Adaptive
- Speed < 30 km/h → project 3 seconds ahead
- Speed 30–80 km/h → project 5 seconds ahead  
- Speed > 80 km/h → project 8 seconds ahead

### FR-04: Relative Velocity Filter

Skip risk calculation entirely if:
- Relative velocity between two vehicles < 10 km/h (they're moving together in traffic)
- Both vehicles moving in same direction AND heading difference < 15° (convoy/following)
- Distance between vehicles > 500m AND closing speed < 5 km/h

These filters reduce unnecessary computation on following traffic and distant vehicles.

### FR-05: Risk Score Output Schema

```json
{
  "pair_id": "veh123-veh456",
  "vehicle_a": "veh123",
  "vehicle_b": "veh456",
  "risk_score": 0.82,
  "alert_tier": 2,
  "time_to_impact_s": 3.4,
  "intersection_distance_m": 28,
  "intersection_type": "uncontrolled",
  "kinematic_score": 0.68,
  "context_modifier": 1.2,
  "prediction_window_s": 5,
  "confidence": "high",
  "computed_at": "2026-05-10T10:00:01.023Z"
}
```

### FR-06: Risk Engine Performance Requirements

| Metric | Target |
|---|---|
| Computation time per vehicle pair | < 10ms |
| Max vehicles in risk window | 1,000 pairs simultaneously |
| Alert dispatch latency (detect → push) | < 100ms |
| Road network query cache hit rate | > 95% (pre-cache tiles for covered region) |

### FR-07: A/B Testing Framework for Algorithm Versions

- Deploy two risk engine versions simultaneously to % of users (e.g. 10% get v2, 90% get v1)
- Measure false positive rate per version via user feedback ("Was this alert helpful?" prompt)
- Allows safe rollout of algorithm improvements

---

## Architecture

```
Telemetry Stream (Kafka/Kinesis)
        ↓
  [Proximity Filter]  ← drop pairs > 500m apart
        ↓
  [Relative Velocity Filter]  ← drop pairs with low relative velocity
        ↓
  [Kinematic Projection]  ← CHAS model with uncertainty cone
        ↓
  [Road Network Context]  ← OSM intersection lookup (cached)
        ↓
  [Risk Score Calculator]  ← base_score × modifier
        ↓
  [Alert Dispatcher]  ← push to affected vehicle(s) via MQTT/WebSocket
```

---

## Acceptance Criteria

- [ ] False positive rate < 5% in intersection scenario test suite (50 test cases)
- [ ] True positive rate > 90% in genuine collision-path test suite (50 test cases)
- [ ] Intersection modifier correctly applied for all 5 intersection types
- [ ] Road network cache pre-loaded correctly for test region before benchmark
- [ ] Risk computation for 1000 pairs completes within 10 seconds on reference server instance
- [ ] A/B framework correctly routes traffic by vehicle_id hash (reproducible split)

---

## Open Questions

1. What OSM license requirements apply to using road data commercially?
2. Should we use server-side OSM tiles or a paid roads API (HERE/Google) for accuracy?
3. Should risk engine run partially on-device to support P2P mode (PRD-02)?

---

## Dependencies

- PRD-02 (Offline Fallback) — on-device version of this engine needed for P2P mode
- PRD-03 (Alert System) — risk_score and alert_tier feed directly into alert dispatch
- PRD-01 (Adaptive Telemetry) — telemetry frequency affects kinematic model accuracy
