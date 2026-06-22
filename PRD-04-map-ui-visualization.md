# PRD-04: Map UI & Real-Time Visualization

## Overview
**Project:** V2X Shield — Software-only Vehicle-to-Everything Safety System  
**Module:** Mobile App — Map & UI Layer  
**Priority:** P0 (Primary driver-facing interface)  
**Estimated Effort:** 4–5 weeks (1 mobile engineer + 1 UI/UX designer)

---

## Problem Statement

The current spec mentions "map view with car icons and warning banners" but provides no detailed UI specifications. Without a precise UI spec, developers will build an inconsistent, distracting, or unsafe interface. Driving UIs have uniquely high stakes — a poorly designed screen can cause the very accidents the app is meant to prevent.

---

## Goals

- Build a minimal-distraction, glanceable driving map interface
- Show user's vehicle and nearby vehicles in real time with clear visual hierarchy
- Display alert overlays without obscuring critical map information
- Support dark mode natively (critical for night driving)

---

## Non-Goals

- Turn-by-turn navigation (this is not a nav app)
- Traffic layer / routing
- CarPlay / Android Auto native integration (separate PRD)

---

## Screens & Components

### Screen 1: Main Driving View

**Layout (portrait orientation primary):**

```
┌─────────────────────────────┐
│  [Status Pill: Live ●]      │  ← Connectivity indicator (PRD-02)
│                             │
│                             │
│         MAP VIEW            │  ← Full-bleed Mapbox / Google Maps
│    [Other vehicles shown    │
│     as colored arrows]      │
│                             │
│       [🚗 MY VEHICLE]       │  ← Always centered, larger icon
│                             │
│─────────────────────────────│
│ Speed: 62 km/h  HDG: 087°  │  ← HUD strip (semi-transparent)
│ Nearby: 3 vehicles          │
└─────────────────────────────┘
```

**Map Behavior:**
- Always keep user's vehicle centered (heading-up orientation, not north-up)
- Zoom level: automatically set based on speed
  - < 30 km/h: zoom 16 (neighborhood level)
  - 30–80 km/h: zoom 14 (street level)
  - > 80 km/h: zoom 12 (area level)
- Show other vehicles only within a configurable radius (default 500m)

### Component: Vehicle Icons on Map

| Vehicle Type | Icon | Color | Size |
|---|---|---|---|
| My vehicle | Filled shield + arrow | Cyan (#00D4FF) | 48dp |
| Nearby — safe | Arrow chevron | White | 32dp |
| Nearby — warning | Arrow chevron | Amber (#FFA500) | 36dp |
| Nearby — critical | Arrow chevron | Red (#FF3333) | 40dp + pulse ring |

- Icon direction = vehicle heading
- Icon opacity fades for vehicles with stale data (> 3 seconds old)
- Tapping a nearby vehicle icon shows a brief tooltip: `{speed} km/h, {distance} m away`

### Component: Alert Overlay (from PRD-03)

**Critical (Tier 1):**
```
┌─────────────────────────────┐
│                             │
│  ⚠️  COLLISION WARNING       │  ← Large red semi-transparent overlay
│  Vehicle on collision path  │
│  Impact in ~1.8 seconds     │
│                             │
│  [  BRAKE NOW  ]            │  ← Large CTA button (visual only, no action needed)
└─────────────────────────────┘
```
- Covers top 40% of screen
- Auto-dismisses when risk_score drops below 0.7 OR after `expires_at` timestamp
- Allows map to still be partially visible

**Warning (Tier 2):**
- Amber banner slides down from top, 60dp height
- Auto-dismisses in 5 seconds
- Does not block map significantly

### Screen 2: Settings

Accessible via gear icon (top-right corner, never during active driving detection):
- Alert sensitivity (PRD-03 FR-05)
- Map style (Dark / Light / Auto)
- Vehicle icon / nickname
- Alert history link
- Privacy settings
- App version + connection diagnostics

### Component: Bottom HUD Strip

Always visible, semi-transparent dark background:

| Field | Format | Example |
|---|---|---|
| My Speed | `XX km/h` | `62 km/h` |
| Heading | `XXX°` | `087°` |
| Nearby vehicles | Count | `Nearby: 3` |
| Connection mode | Icon | 📡 (cloud) / 🔵 (BT) |

HUD must NOT require interaction — display only.

---

## Map Provider

**Recommended: Mapbox GL (React Native / Native)**
- Reasons: offline tile support, deep customization, good dark mode, heading-up support
- Alternative: Google Maps SDK if Maps API already provisioned
- Tile caching: pre-cache tiles for a 10km radius around current position for offline use

**Custom Map Style:**
- Dark base style (Mapbox Dark or custom)
- Remove POI clutter (restaurants, shops) — only roads, terrain, major landmarks
- Roads highlighted in muted blue-grey; highway in slightly brighter shade

---

## Non-Functional Requirements

- Map renders at stable 60fps during driving (no jank during vehicle icon updates)
- Vehicle icon position update latency on screen: ≤ 100ms from data receipt
- Alert overlay render time: ≤ 50ms from alert receipt
- App must work in portrait AND landscape (tablet / windshield mount users)
- All interactive elements: minimum 48dp touch target (WCAG AA)
- Dark mode: fully supported, default when OS is in dark mode

---

## Accessibility

- Alert text must be announced via TalkBack / VoiceOver (accessibility label on all alert components)
- Color-blind safe: do not rely on red/green alone — use icons + text alongside color
- Font size: respect OS font size setting (no hardcoded small text)

---

## Acceptance Criteria

- [ ] Map loads and shows user position within 3 seconds of app launch
- [ ] Nearby vehicle icons appear within 500ms of server telemetry receipt
- [ ] Heading-up orientation works correctly during actual driving test
- [ ] Critical alert overlay appears within 200ms (matches PRD-03 requirement)
- [ ] Auto-zoom changes smoothly when crossing speed thresholds
- [ ] Dark mode is pixel-perfect and readable at night
- [ ] HUD strip remains visible and readable in bright sunlight (contrast audit)
- [ ] Stale vehicle icons fade correctly after 3 seconds of no update

---

## Open Questions

1. Should we show a minimap in landscape mode or full-screen map?
2. Do we show pedestrian V2X beacons (if future PRD adds it) differently from vehicle icons?
3. Should the map rotate or lock orientation when device is mounted sideways in a car holder?

---

## Design Assets Required

- Vehicle arrow icon set (SVG, all 4 states listed above)
- Shield logo in 3 sizes (map center icon, app icon, splash screen)
- Alert overlay Figma components (for developer handoff)
- HUD strip component in light + dark variants

---

## Dependencies

- PRD-03 (Alert System) — alert tier and payload used by overlay component
- PRD-02 (Offline Fallback) — connectivity indicator and stale-data visual states
- PRD-01 (Adaptive Telemetry) — update frequency determines icon refresh rate
