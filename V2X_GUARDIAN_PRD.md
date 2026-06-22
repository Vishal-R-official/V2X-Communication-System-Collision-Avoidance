# 🚗 V2X GUARDIAN — Product Requirements Document
## For: Antigravity Development Team
## Version: 1.0 | Date: May 2026 | Classification: Internal

---

> **⚠️ DEVELOPER DIRECTIVE — READ FIRST**
> You are acting as a senior full-stack developer building a production-grade mobile application.
> **DO NOT** skip any section. **CHECK TWICE** before implementing any feature.
> **DO NOT** make assumptions — every ambiguity is documented below.
> **DO NOT** copy-paste the prototype code — rebuild from scratch using this PRD.
> The prototype (V2X Safety Core / V2X Live web app) was a proof-of-concept.
> This document specifies the REAL product: a native-quality mobile app.

---

## TABLE OF CONTENTS

1. [Executive Summary & Vision](#1-executive-summary--vision)
2. [Prototype Analysis — What We Have](#2-prototype-analysis--what-we-have)
3. [Product Overview — What We Are Building](#3-product-overview--what-we-are-building)
4. [Target Users & Use Cases](#4-target-users--use-cases)
5. [Core Features — Detailed Specifications](#5-core-features--detailed-specifications)
6. [Unique Differentiating Features](#6-unique-differentiating-features)
7. [Ambulance Detection Feature — Full Spec](#7-ambulance-detection-feature--full-spec)
8. [Screen-by-Screen UX Specification](#8-screen-by-screen-ux-specification)
9. [System Architecture (Mobile-First)](#9-system-architecture-mobile-first)
10. [Data Models & API Contracts](#10-data-models--api-contracts)
11. [Real-Time Engine Specification](#11-real-time-engine-specification)
12. [Risk & Collision Detection Logic](#12-risk--collision-detection-logic)
13. [Notification System](#13-notification-system)
14. [Performance Requirements](#14-performance-requirements)
15. [Security & Privacy](#15-security--privacy)
16. [Tech Stack Decisions (Final)](#16-tech-stack-decisions-final)
17. [Implementation Phases](#17-implementation-phases)
18. [Testing Requirements](#18-testing-requirements)
19. [Known Issues from Prototype to Fix](#19-known-issues-from-prototype-to-fix)
20. [Definition of Done](#20-definition-of-done)

---

## 1. EXECUTIVE SUMMARY & VISION

### Product Name
**V2X Guardian** (working name — final branding TBD)

### One-Line Description
A smartphone-based Vehicle-to-Everything (V2X) safety app that warns drivers of collisions, hazards, and emergency vehicles in real time — using only their phone, no special hardware required.

### The Problem We Are Solving (That Nobody Has Solved Well)
1. **DSRC/C-V2X hardware is $300–$2000 per vehicle** — nobody retrofits their car. Our solution: $0, just install an app.
2. **Ambulances get stuck in traffic killing patients** — drivers don't know an ambulance is approaching from 3 blocks away. Our solution: real-time ambulance proximity alerts.
3. **Blind intersections kill thousands every year** — you can't see a car speeding through a red light until it's too late. Our solution: V2V collision prediction via cloud.
4. **Wrong-way drivers on highways** — no system warns oncoming drivers. We can detect and broadcast this.
5. **No unified safety layer for Indian roads** — designed specifically for high-density, chaotic traffic patterns like Delhi NCR, Mumbai, Bengaluru.

### Success Criteria
- App works reliably on a moving vehicle (60–120 km/h) with <300ms alert latency
- Ambulance detection works within 500m radius with >95% accuracy
- Zero false positives during normal driving (no alert fatigue)
- Battery usage under 8% per hour of driving
- App works in background without being killed by Android/iOS

---

## 2. PROTOTYPE ANALYSIS — WHAT WE HAVE

### What Was Built (from video analysis)
The prototype consists of two web applications running locally:

**Module 04 — V2X Operational Dashboard (ops view)**
- Fleet monitor panel (left) showing VH001, VH002, VH003, AK5747
- Leaflet + OpenStreetMap map centered on Delhi NCR
- Vehicle icons (blue arrows) with heading direction
- Popup on click: Speed, Heading, Lat/Lon, Updated timestamp
- WebSocket connection (ws://127.0.0.1:8080)
- Live telemetry stream (bottom left): VH001 84.4 km/h 288° [28.682...]
- Alert Feed (right): "No alerts — all clear" / "CRITICAL — COLLISION_WARNING"
- Risk Analytics: Critical/High/Medium/Low counts
- Alert Type Distribution chart (bar — collision_warn: 4)
- Risk Score History (line chart: 0.40)
- Status bar: WS Connected, Risk Engine, 18 msgs/s, 3 vehicles, clock

**V2X Live — Driver Client (mobile-style view)**
- Header: "V2X Live | Live" with vehicle/alert/msg/s counts, Register Vehicle button, clock
- Left panel: MY VEHICLE section with Vehicle ID field, Display Name, Vehicle Type dropdown (Car/Truck/Bike), Register & Join Network button
- Map: Dark theme (CARTO dark basemap), Leaflet + OSM
- Vehicle markers: cyan/blue arrows on map
- Active Vehicles list: VH001 (83 km/h, 6687m away), VH002, VH003
- Alert Feed (right): "CRITICAL — COLLISION_WARNING" with details, vehicle ID, timestamp
- After registration: Green status card with vehicle ID, GPS coordinates, speed
- "Leave Network" button
- Demo mode: GPS simulated

**What Works in Prototype**
- WebSocket real-time communication
- Vehicle telemetry broadcasting
- Basic collision warning (kinematic: closing speed + separation)
- Map rendering with vehicle arrows
- Vehicle registration flow
- Alert feed with critical warnings

**What Needs to Be Fixed/Rebuilt**
- See Section 19 for full bug/issue list
- The entire UI must become a mobile-first native app (not a web dashboard)
- Web-only: no background running, no real GPS, no real OS notifications
- No ambulance detection
- No voice alerts
- No offline mode
- No route intelligence
- No onboarding
- Collision algorithm too simplistic (72m separation hardcoded?)
- No real device credential management

---

## 3. PRODUCT OVERVIEW — WHAT WE ARE BUILDING

### Platform
**React Native (Expo)** — cross-platform iOS + Android from single codebase.
- Target: Android 10+ (API 29+), iOS 14+
- Primary market: India (Android dominant — build for Android first)

### App Type
Foreground service app with always-on background mode. NOT a casual app — it runs while driving, like Waze or Google Maps.

### Core App Modes
1. **DRIVING MODE** — active, full-screen map with proximity radar, alerts
2. **IDLE MODE** — app is running in background, not driving (speed < 5 km/h for >60s)
3. **SETUP MODE** — first time or vehicle registration
4. **FLEET/OPS MODE** — optional ops dashboard view (for fleet managers, separate login)

---

## 4. TARGET USERS & USE CASES

### Primary User: Individual Driver
- Age: 22–55, owns/drives a car, bike, or truck
- Has Android/iOS smartphone, data plan
- Drives in urban/semi-urban India
- Pain point: Unexpected hazards, ambulances stuck, blind intersections

### Secondary User: Fleet Manager / Dispatch
- Manages 5–500 vehicles (logistics, taxi, school bus)
- Needs ops dashboard to monitor all vehicles
- Wants incident reports and near-miss data

### Key Use Cases

**UC-01: Driver receives collision warning**
- Driver is approaching intersection at 60 km/h
- Another vehicle is crossing perpendicular at 70 km/h
- App detects collision trajectory 3–4 seconds ahead
- App emits loud audio alert + full-screen red banner
- Driver brakes → collision avoided

**UC-02: Ambulance approaching from behind**
- Ambulance siren detected OR ambulance is registered as emergency vehicle in network
- App detects ambulance is 200m behind, closing at 60 km/h relative speed
- App gives voice alert: "Ambulance approaching from behind — pull left"
- App shows amber overlay on map with ambulance icon

**UC-03: Wrong-way driver detection**
- Vehicle VH007 is broadcasting heading 180° on a one-way road (others heading 0°)
- System detects head-on approach vector
- All vehicles within 500m receive "WRONG WAY DRIVER AHEAD" alert

**UC-04: Fleet manager monitors vehicles**
- Fleet manager opens ops view
- Sees all 12 trucks on map
- One truck idle too long → alert
- One truck exceeding speed limit → alert

**UC-05: App runs in background while music plays**
- Driver is playing Spotify, app is backgrounded
- Collision detected: system pushes heads-up notification + plays alert sound over music

---

## 5. CORE FEATURES — DETAILED SPECIFICATIONS

### F-01: Vehicle Registration & Identity

**What it does:** Assigns a persistent, unique vehicle identity to the app/device.

**Fields:**
- Vehicle ID (auto-generated UUID on first launch, user can customize: max 8 chars, alphanumeric)
- Display Name (e.g., "Vishal's Swift")
- Vehicle Type: Car | Bike | Truck | Bus | Auto-rickshaw
- Color (for map icon differentiation — picker with 8 presets)

**Storage:** AsyncStorage (local) + cloud sync (on registration)

**Behavior:**
- First launch → mandatory onboarding flow → registration
- After registration, ID is permanent (not changeable without re-install)
- If server unreachable during registration → store locally, sync when online
- Device can only have ONE active vehicle ID at a time

**Developer note:** Generate UUID v4 on first install. Store in encrypted AsyncStorage. Never expose raw UUID to user; show short ID like "AK5747" derived from UUID hash.

---

### F-02: Real GPS Location & Telemetry

**What it does:** Continuously reads device GPS and sends telemetry to server.

**Data collected per telemetry packet:**
```json
{
  "vehicle_id": "AK5747",
  "timestamp": "2026-05-05T09:14:00.123Z",
  "lat": 28.63214,
  "lon": 77.21735,
  "speed_kmh": 39.5,
  "heading_deg": 50.2,
  "accuracy_m": 5.2,
  "vehicle_type": "car",
  "is_emergency": false
}
```

**GPS Polling Rates (adaptive):**
- Speed > 30 km/h → every 500ms (2 Hz)
- Speed 5–30 km/h → every 1s (1 Hz)
- Speed < 5 km/h → every 5s (0.2 Hz) — IDLE mode
- Speed = 0 for >60s → every 30s — PARKED mode

**Accuracy filtering:**
- Discard GPS readings with accuracy > 50m
- Use Kalman filter (or expo-location smoothing) to reduce GPS jitter
- Minimum speed threshold: 2 km/h (below = 0)

**Platform specifics:**
- Android: Use foreground service with notification to keep GPS alive (LocationManager / expo-location with foreground service)
- iOS: Use "Always" location authorization + Background Modes: "Location updates"
- Show persistent "V2X Guardian — Protecting your drive" notification when active

**Developer note:** On Android, you MUST implement a foreground service or the OS will kill GPS after ~5 minutes when screen is off. Use `expo-task-manager` with `BACKGROUND_FETCH` and `LOCATION` tasks.

---

### F-03: Real-Time Network — WebSocket + MQTT

**What it does:** Maintains persistent connection to cloud backend for telemetry push and alert receipt.

**Protocol decision:**
- **Telemetry upload:** MQTT over WebSocket (or plain WebSocket publish) to `/telemetry/vehicle/{id}`
- **Alert receipt:** WebSocket subscribe to `/alerts/vehicle/{id}` and `/alerts/region/{geohash}`
- **Fallback:** HTTP POST every 2s if WebSocket disconnects

**Connection lifecycle:**
1. App launch → connect WebSocket to `wss://api.v2xguardian.com/ws`
2. Send auth handshake: `{"action": "auth", "vehicle_id": "AK5747", "token": "JWT..."}`
3. Start telemetry publish loop (per F-02 rates)
4. Listen for messages on socket
5. On disconnect → exponential backoff reconnect (1s, 2s, 4s, 8s, max 30s)
6. On reconnect → re-authenticate, re-subscribe

**Message types received from server:**
```json
// Collision warning
{"type": "collision_warning", "risk_level": "critical", "closing_speed_ms": -12.5, "separation_m": 85, "time_to_collision_s": 3.2, "threat_vehicle_id": "VH002", "direction": "ahead"}

// Ambulance approaching
{"type": "ambulance_approaching", "ambulance_id": "AMB_DL_001", "distance_m": 180, "direction": "behind", "eta_s": 8}

// Wrong-way driver
{"type": "wrong_way_driver", "distance_m": 320, "direction": "ahead"}

// Speed zone
{"type": "speed_zone", "limit_kmh": 40, "zone_type": "school"}

// All clear (cancel previous alert)
{"type": "all_clear", "cancels_alert_id": "abc123"}
```

**Developer note:** Implement a message queue on the client side. If alerts arrive while screen is off, queue them and fire OS notification + audio. Never drop alerts even if app is in background.

---

### F-04: Live Map View (Primary Driving Screen)

**What it does:** Shows driver's position, nearby vehicles, and alert overlays on a map.

**Map provider:** Mapbox (preferred for offline tiles + custom styling) OR Leaflet via react-native-maps WebView fallback.

**Map layers:**
1. Base map (dark theme for night, auto light/dark by time)
2. My vehicle: Large green arrow, always centered (heading-up orientation)
3. Nearby vehicles: Colored arrows (color = vehicle type). Max render: 20 nearest
4. Ambulance vehicles: Red cross icon with pulsing animation
5. Alert overlay: Red/amber transparent circle around threat vectors
6. Predicted path lines: Thin dotted line showing 5-second trajectory of nearby vehicles when risk > 0.5

**Camera behavior:**
- Default: Heading-up, my vehicle centered, zoom level 16 (street level ~200m radius)
- Auto-zoom: If alert involves vehicle >500m away, zoom out to show it
- User can manually pan/zoom; auto-recenters after 10s of no interaction

**Nearby vehicle display rules:**
- Show vehicles within 500m radius always
- Show vehicles 500m–2km if collision risk > 0.3
- Do NOT show vehicles >2km (noise reduction)
- Each vehicle shows: arrow icon + ID label + speed badge

**Map performance:**
- Must render at 30fps minimum while GPS is updating
- No blocking operations on UI thread during map updates
- Use clustering for >10 vehicles in same area

---

### F-05: Alert System (Driver-Facing)

**What it does:** Notifies driver of hazards in a way that is impossible to miss but doesn't distract.

**Alert Levels and behaviors:**

| Level | Trigger | Visual | Audio | Haptic |
|-------|---------|--------|-------|--------|
| CRITICAL | TTC < 3s | Full-screen red overlay + large text | Loud 3-beep tone | Strong 3× vibration |
| HIGH | TTC 3–7s | Top banner red, 60% screen | Medium 2-beep tone | 2× vibration |
| MEDIUM | TTC 7–15s | Top banner amber, 30% screen | Single soft beep | 1× vibration |
| INFO | Speed zone, proximity update | Bottom toast | None | None |
| AMBULANCE | Within 500m | Full-screen amber overlay | Voice: "Ambulance ahead/behind" | 2× vibration |

**Alert display requirements:**
- CRITICAL alert must appear even if phone is locked (use full-screen intent on Android, critical notification on iOS)
- Text must be readable at a glance: minimum 32sp font, white on colored background
- Alert shows: Alert type, distance, direction arrow (⬆️ ⬅️ ➡️ ⬇️), time-to-impact
- Alert auto-dismisses after threat passes (all_clear received or TTC recalculated > 20s)
- User can manually dismiss HIGH/MEDIUM with swipe — not CRITICAL
- Alert history saved for last 50 alerts (viewable in session log)

**Voice alerts (Text-to-Speech):**
- CRITICAL: "Collision warning — vehicle ahead — brake now"
- AMBULANCE: "Emergency vehicle approaching from [direction] — move to left"
- WRONG WAY: "Warning — wrong way driver ahead"
- Use device TTS (expo-speech). Interrupt music if necessary.
- Language: English default, Hindi option ("सामने से टक्कर का खतरा")

---

## 6. UNIQUE DIFFERENTIATING FEATURES

These features do NOT exist in any competitor app today. This is what makes V2X Guardian genuinely new.

### U-01: Predictive Path Intersection (Not Just Proximity)

**Problem with existing apps:** They warn you when you're ALREADY close to another vehicle (geofence-based). By then it may be too late.

**Our approach:** Project each vehicle's trajectory 5 seconds forward using physics. If projected paths INTERSECT within a danger zone, alert both drivers BEFORE they are close.

**Algorithm:**
```
For each pair of nearby vehicles (A, B):
  posA_t = posA + (speedA × headingA_vector × t)  for t = [1,2,3,4,5]s
  posB_t = posB + (speedB × headingB_vector × t)  for t = [1,2,3,4,5]s
  min_separation = min(distance(posA_t, posB_t)) for all t
  time_of_closest = argmin(distance(posA_t, posB_t))
  if min_separation < DANGER_THRESHOLD[vehicle_types]:
    generate_alert(risk_score, time_of_closest)
```

**Danger thresholds (by vehicle type pair):**
- Car-Car: 15m
- Car-Truck: 20m
- Bike-Any: 10m
- Any-Any at >100 km/h combined: 25m

**This is unique because:** Other proximity apps use only current distance. We use FUTURE distance based on physics. A car 200m away heading directly at you at 100 km/h is MORE dangerous than a car 50m away that's perpendicular. Our system knows this.

---

### U-02: Collective Hazard Intelligence (Swarm Safety)

**Problem:** A pothole, oil spill, or obstacle only gets reported once. Other drivers heading toward it don't know.

**Feature:** When a driver brakes hard (deceleration > 0.4g detected by accelerometer), the app automatically broadcasts a "sudden braking" event tagged to that GPS location. Other vehicles approaching that same location within the next 60s receive a warning.

**Data required:** Accelerometer (IMU) via `expo-sensors`. No camera needed.

**Event types auto-detected:**
- Hard brake: deceleration > 0.4g for >500ms
- Sharp swerve: lateral acceleration > 0.5g
- Sudden stop: speed drop > 30 km/h in < 2s

**Privacy:** Only GPS location + event type is shared. No ID attached to broadcast hazard events.

**Developer note:** This turns every V2X Guardian user into a passive road hazard reporter. The more users, the better the network.

---

### U-03: Smart Speed Zone Awareness (AI-Powered)

**Feature:** App automatically identifies when driver is entering speed-restricted zones (school zones, hospital zones, market areas) based on map data + historical braking patterns, and issues a gentle reminder before entry.

**Data sources:**
- OpenStreetMap speed limit tags (free, global)
- Crowdsourced braking pattern clusters from U-02
- Time-of-day rules (school zones active 8–9am, 3–4pm only)

**Alert behavior:** INFO-level banner ("School zone ahead — limit 25 km/h"). No harsh warning unless speed > 1.5× limit.

---

### U-04: Offline Corridor Mode

**Problem:** Tunnels, rural areas, and network dead zones break the system. Suddenly losing alerts is dangerous.

**Feature:** When network drops (detected within 500ms), app switches to LOCAL-ONLY mode:
- Uses last known positions of other vehicles
- Extrapolates their positions forward using physics
- Shows "NETWORK LOST — LOCAL MODE" banner
- Continues to provide estimated collision warnings for up to 15s based on last data
- Audio alert: "Network connection lost — drive cautiously"

**Developer note:** Cache last 30 seconds of all nearby vehicle telemetry locally. On disconnect, use this cache to continue risk calculations.

---

### U-05: Night Vision Mode

**Feature:** After 8pm, app automatically switches map to ultra-dark theme with higher contrast alert colors and larger text. Screen brightness auto-reduces to 30% to avoid blinding driver.

**Developer note:** Use the device's ambient light sensor (`expo-sensors/DeviceMotion`) and time-of-day logic.

---

## 7. AMBULANCE DETECTION FEATURE — FULL SPEC

> **This is a PRIORITY 1 feature. Build it right.**

### Why This Matters
In India, ambulances take an average of 20 minutes longer than necessary due to traffic. Patients die because of this. If every driver within 500m of an approaching ambulance got a 15-second warning, lanes would clear. This feature can save lives measurably.

### Detection Method: Hybrid Approach

The app uses TWO parallel methods and triggers alert if EITHER detects an ambulance:

**Method A: Registered Emergency Vehicle Network**
- Ambulance dispatch centers, hospitals, and emergency services can register ambulances in the V2X Guardian backend with flag `is_emergency: true`
- When an ambulance broadcasts telemetry, the server attaches `"vehicle_class": "ambulance"` to nearby vehicle alerts
- Any V2X Guardian user within 500m gets the ambulance alert

**Method B: Acoustic Siren Detection (On-Device AI)**
- The app continuously (passively) monitors microphone audio when in DRIVING MODE
- A lightweight on-device ML model (TensorFlow Lite, <5MB) classifies audio patterns
- If ambulance/fire siren pattern detected with confidence > 85%: trigger AMBULANCE alert
- Microphone is only active for 200ms every 3 seconds (NOT continuous) to save battery
- Audio data is NEVER sent to server — all processing on-device

**Siren detection model training data:**
- Indian ambulance sirens (different from Western sirens — multi-tone, 1-3 kHz range)
- Police sirens
- Fire truck horns
- Background traffic noise (negative samples)
- Use pre-trained audio classification model (YAMNet or MobileNet-Audio) fine-tuned on Indian emergency sirens

**Developer note:** Pre-trained model must be bundled with the app. Use `react-native-audio-record` or `expo-av` for audio sampling. Process in background thread. Model inference must complete in <50ms.

---

### Ambulance Alert UX Flow

**Trigger condition:** Ambulance detected (either method) within 500m

**Step 1 — Initial alert (distance: 500m–200m):**
- Amber full-screen overlay appears
- Large ambulance icon (🚑) pulsing
- Text: "AMBULANCE APPROACHING"
- Sub-text: "180m behind you • Moving at 65 km/h • ETA ~8 seconds"
- Direction arrow showing which direction ambulance is coming from
- Voice: "Ambulance approaching from behind. Please move to the left."

**Step 2 — Immediate alert (distance < 200m):**
- Red full-screen overlay
- Text: "PULL OVER NOW"
- Sub-text: "Ambulance 80m behind — Move to left immediately"
- Continuous audio beeping
- Repeat voice alert every 3 seconds

**Step 3 — Passing alert (ambulance passes driver):**
- Overlay clears
- Brief info toast: "Ambulance has passed. Resume normal driving."
- Soft single chime

**Direction detection:**
- Calculate bearing from driver's heading to ambulance's position
- Categorize as: AHEAD, BEHIND, LEFT, RIGHT, FRONT-LEFT, FRONT-RIGHT, REAR-LEFT, REAR-RIGHT
- Show large directional arrow (8-direction compass)

**Edge cases:**
- Multiple ambulances: Show count ("2 ambulances — one behind, one left")
- Ambulance stationary: No alert (not in motion)
- Driver already stopped: Show info only, no urgent alert

---

### Ambulance Corridor Feature (Unique — Never Done Before)

**Concept:** When an ambulance is traveling on a known route (hospital pickup → hospital destination), we can pre-warn ALL vehicles along the ENTIRE route — not just those currently near the ambulance.

**How it works:**
1. Ambulance dispatch system sends route to V2X Guardian backend (optional integration)
2. Backend geofences the route corridor (±50m buffer around route)
3. All V2X Guardian users whose predicted path intersects the corridor in the next 2 minutes get a pre-warning: "Ambulance route alert — emergency vehicle will pass your location in ~45 seconds. Be ready to yield."
4. As ambulance progresses, corridor alerts update in real time

**Impact:** Ambulance gets a "virtual green corridor" through traffic. People move BEFORE the ambulance arrives.

**Developer note:** This requires ambulance dispatch integration. Build the client-side display first. Backend integration is Phase 2.

---

## 8. SCREEN-BY-SCREEN UX SPECIFICATION

### Screen 1: Splash / App Launch
- Background: Deep dark (#0A0F1E)
- Logo: V2X Guardian icon (shield + signal waves)
- Loading text: "Connecting to safety network..."
- Duration: 1.5s max, then auto-navigate

### Screen 2: Onboarding (First Launch Only — 3 slides)
- **Slide 1:** "Real-time collision warnings" — illustration of two cars on course, alert overlay
- **Slide 2:** "Ambulance alerts — save lives" — ambulance icon, driver pulling over
- **Slide 3:** "Your data, your privacy" — lock icon, "We never sell your data"
- Skip button always visible
- Progress dots at bottom

### Screen 3: Vehicle Registration
- Header: "Set up your vehicle"
- Auto-generated ID shown (e.g., "AK5747") — user can tap to edit
- Display Name field
- Vehicle Type selector (visual cards, not dropdown): 🚗 Car | 🏍️ Bike | 🚛 Truck | 🚌 Bus | 🛺 Auto
- "Start Protecting" primary button (cyan #00D4E8)
- On tap: request location permission → request microphone permission (with explanation) → connect to network → navigate to main driving screen

### Screen 4: Main Driving Screen (PRIMARY)
**Layout (portrait mobile):**
```
┌────────────────────────────────┐
│  V2X Guardian  •LIVE    [≡]   │  ← Header (compact, 48px)
│  3 vehicles  0 alerts  18ms   │  ← Status bar
├────────────────────────────────┤
│                                │
│                                │
│         MAP VIEW               │  ← 60% of screen
│    [north-up or heading-up]    │
│    [my vehicle = green arrow]  │
│                                │
│                                │
├────────────────────────────────┤
│ MY POSITION                    │  ← Live data strip (compact)
│ 39.5 km/h  →50°  GPS:5m       │
├────────────────────────────────┤
│ NEARBY (3)                     │  ← Nearby vehicles list
│ 🚗 VH001  83km/h  ↑ 234m away │
│ 🚗 VH002  44km/h  → 180m away │
│ 🏍️ VH003  0km/h   ↓ 98m away  │
└────────────────────────────────┘
```
- Map takes majority of screen
- Data strip at bottom is collapsible (tap to hide)
- Header has: menu (≡), connection status dot (green/red), live/offline badge

**Landscape mode:** Map takes full screen, other data in transparent overlay panels

### Screen 5: Alert Overlay (appears OVER Screen 4)
- Covers 100% of screen for CRITICAL
- Covers top 50% for HIGH
- Transparent bottom so driver can still see road context on map
- NEVER block the map entirely (driver needs to see where to steer)
- Dismiss: swipe down (HIGH/MEDIUM only)

### Screen 6: Ambulance Alert Screen
- Amber background (#FF8C00) gradient
- Ambulance icon (animated pulsing red cross — 120×120px)
- Direction compass (shows 8 directions, one highlighted)
- Distance counter (updating live)
- ETA countdown
- "MOVE TO LEFT" or "PULL OVER" instruction in large bold text
- Audio playing (interruptable with volume buttons)

### Screen 7: Alert History
- Reverse chronological list of last 50 alerts this session
- Each entry: alert type icon, message, timestamp, vehicle ID
- Filter tabs: ALL | CRITICAL | AMBULANCE | HAZARD
- Exportable as CSV (for insurance/reporting purposes)

### Screen 8: Settings
- Alert sensitivity: LOW / MEDIUM / HIGH (affects minimum TTC threshold)
- Audio: ON/OFF, volume override
- Voice language: English / Hindi
- Night mode: Auto / Always / Never
- Data sharing: Allow hazard broadcasting (U-02): ON/OFF
- Show other vehicle IDs on map: ON/OFF
- Privacy: Anonymize my ID to others (shows random code instead of set name)
- About, Licenses, Privacy Policy

### Screen 9: Fleet/Ops Dashboard (Optional — Fleet Users)
- Full-width map with ALL vehicles
- Left drawer: vehicle list with live stats
- Right panel: Alert feed, risk analytics
- (Essentially a mobile-optimized version of the existing Module 04 dashboard)
- Only accessible with fleet manager login

---

## 9. SYSTEM ARCHITECTURE (MOBILE-FIRST)

```
┌─────────────────────────────────────────────────────────────┐
│                     MOBILE APP (React Native)                │
│  ┌────────────┐  ┌────────────┐  ┌────────────────────────┐ │
│  │ GPS Layer  │  │ IMU Layer  │  │ Audio/Mic Layer        │ │
│  │(expo-loc.) │  │(expo-sens.)│  │(ambulance detection)   │ │
│  └─────┬──────┘  └─────┬──────┘  └─────────────┬──────────┘ │
│        │               │                        │            │
│  ┌─────▼───────────────▼────────────────────────▼──────────┐ │
│  │              Telemetry Engine                            │ │
│  │  - Adaptive polling    - Kalman filter GPS              │ │
│  │  - IMU event detection - Audio event detection          │ │
│  └─────────────────────┬────────────────────────────────────┘ │
│                        │                                    │
│  ┌─────────────────────▼────────────────────────────────────┐ │
│  │              Network Layer                               │ │
│  │  - WebSocket client    - Reconnection logic             │ │
│  │  - Message queue       - Offline cache                  │ │
│  └─────────────────────┬────────────────────────────────────┘ │
│                        │                                    │
│  ┌─────────────────────▼────────────────────────────────────┐ │
│  │              Alert Engine                                │ │
│  │  - Alert prioritization - Local risk calc (offline mode)│ │
│  │  - Notification trigger - TTS dispatch                  │ │
│  └─────────────────────┬────────────────────────────────────┘ │
│                        │                                    │
│  ┌─────────────────────▼────────────────────────────────────┐ │
│  │              UI Layer (React Native)                     │ │
│  │  - Map view            - Alert overlays                 │ │
│  │  - Driving HUD         - Ambulance screen               │ │
│  └──────────────────────────────────────────────────────────┘ │
└──────────────────────────┬──────────────────────────────────┘
                           │ WSS / HTTPS
┌──────────────────────────▼──────────────────────────────────┐
│                     CLOUD BACKEND                            │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐ │
│  │  WebSocket   │  │   Risk       │  │  Vehicle           │ │
│  │  Gateway     │  │   Engine     │  │  Registry          │ │
│  │  (Node.js)   │  │  (Node.js)   │  │  (PostgreSQL)      │ │
│  └──────┬───────┘  └──────┬───────┘  └────────────────────┘ │
│         │                 │                                   │
│  ┌──────▼─────────────────▼──────────────────────────────┐   │
│  │              Message Bus (Redis Pub/Sub)               │   │
│  └─────────────────────────────────────────────────────┘    │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │              Geospatial Index (Redis GEO)               │  │
│  │  - GEORADIUS queries for nearby vehicles               │  │
│  │  - Geohash-based regional grouping                     │  │
│  └─────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### Backend Components

**WebSocket Gateway (Node.js + ws library)**
- Handles all client connections
- Routes incoming telemetry to Redis
- Routes outgoing alerts to correct client connections
- Horizontal scaling with Redis adapter (sticky sessions not required)

**Risk Engine (Node.js worker processes)**
- Subscribes to all telemetry from Redis
- Every 500ms: runs trajectory intersection algorithm for all vehicle pairs within shared geohash tiles
- Generates alert events, publishes to Redis
- Stateless workers — can scale horizontally

**Geospatial Index (Redis GEO commands)**
- `GEOADD vehicles:active {lon} {lat} {vehicle_id}` on every telemetry update
- `GEORADIUS vehicles:active {lon} {lat} 500m` to find nearby vehicles in O(log N)
- TTL: vehicle removed from index after 10s of no updates (vehicle offline)

**Vehicle Registry (PostgreSQL)**
- Stores vehicle profiles, user accounts, credentials
- Emergency vehicle registry (ambulances, fire trucks)
- Historical incident data (for analytics)

---

## 10. DATA MODELS & API CONTRACTS

### Telemetry Message (Client → Server)
```json
{
  "type": "telemetry",
  "vehicle_id": "AK5747",
  "ts": 1746432840123,
  "lat": 28.63214,
  "lon": 77.21735,
  "speed_kmh": 39.5,
  "heading_deg": 50.2,
  "accuracy_m": 5.2,
  "alt_m": 220.0,
  "vehicle_type": "car",
  "is_emergency": false,
  "imu_event": null
}
```

### IMU Event (embedded in telemetry when triggered)
```json
{
  "imu_event": {
    "type": "hard_brake",
    "decel_g": 0.62,
    "duration_ms": 800,
    "lat": 28.63214,
    "lon": 77.21735
  }
}
```

### Alert Message (Server → Client)
```json
{
  "type": "alert",
  "alert_id": "alrt_20260505_001",
  "alert_class": "collision_warning",
  "risk_level": "critical",
  "target_vehicle_id": "AK5747",
  "threat_vehicle_id": "VH002",
  "threat_vehicle_type": "car",
  "separation_m": 85.2,
  "closing_speed_ms": -12.5,
  "time_to_collision_s": 3.2,
  "direction": "ahead",
  "bearing_deg": 47.3,
  "ts": 1746432840500,
  "expires_ts": 1746432860500
}
```

### Ambulance Alert (Server → Client)
```json
{
  "type": "alert",
  "alert_id": "alrt_amb_001",
  "alert_class": "ambulance_approaching",
  "risk_level": "high",
  "target_vehicle_id": "AK5747",
  "ambulance_id": "AMB_AIIMS_001",
  "ambulance_name": "AIIMS Ambulance 3",
  "distance_m": 180,
  "direction": "behind",
  "bearing_deg": 227.0,
  "closing_speed_ms": -8.3,
  "eta_s": 12,
  "ts": 1746432840500
}
```

### REST API Endpoints

**POST /api/v1/register**
- Register new vehicle
- Body: `{vehicle_id, display_name, vehicle_type, device_token}`
- Response: `{success, jwt_token, registered_at}`

**POST /api/v1/emergency-register** (admin only)
- Register ambulance or emergency vehicle
- Body: `{vehicle_id, emergency_type, operator_name, license_plate}`

**GET /api/v1/vehicles/nearby?lat=&lon=&radius_m=500**
- Get nearby active vehicles (for initial map load)
- Response: `{vehicles: [{vehicle_id, lat, lon, speed_kmh, heading_deg, vehicle_type, last_seen_ms}]}`

**GET /api/v1/alerts/history?vehicle_id=&since_ts=**
- Get alert history for session playback

**POST /api/v1/telemetry** (HTTP fallback)
- For when WebSocket is unavailable

---

## 11. REAL-TIME ENGINE SPECIFICATION

### WebSocket Message Flow (Complete)

```
Client opens WSS connection
  → Client sends: {"type":"auth","vehicle_id":"AK5747","token":"JWT..."}
  → Server validates JWT
  → Server sends: {"type":"auth_ok","connected_vehicles":3,"server_ts":...}
  → Client sends telemetry every 500ms (while driving)
  → Server receives telemetry, stores in Redis GEO, publishes to risk engine
  → Risk engine runs every 500ms, computes collision pairs
  → If risk detected: server sends alert to affected client connection
  → Client receives alert, triggers UI + audio
  → If vehicle goes offline: server removes from GEO index after 10s TTL
```

### Risk Calculation Cycle (Server, every 500ms)

```python
# Pseudocode — implement in Node.js
for each active_vehicle in redis_geo_index:
    nearby = redis.GEORADIUS(vehicle.lat, vehicle.lon, 1000m)
    for each other_vehicle in nearby:
        risk = calculate_trajectory_risk(vehicle, other_vehicle)
        if risk.score > 0.3:
            alert = generate_alert(risk)
            redis.publish(f"alerts:{vehicle.id}", alert)
            redis.publish(f"alerts:{other_vehicle.id}", alert)
```

### Trajectory Risk Function (Core Algorithm)

```javascript
function calculateTrajectoryRisk(vehicleA, vehicleB) {
  const LOOK_AHEAD_SECONDS = 5;
  const STEP_SIZE = 0.5; // seconds
  
  let minSeparation = Infinity;
  let timeOfMinSep = 0;
  
  for (let t = 0; t <= LOOK_AHEAD_SECONDS; t += STEP_SIZE) {
    // Project positions forward
    const posA = projectPosition(vehicleA, t);
    const posB = projectPosition(vehicleB, t);
    const sep = haversineDistance(posA, posB);
    
    if (sep < minSeparation) {
      minSeparation = sep;
      timeOfMinSep = t;
    }
  }
  
  const dangerThreshold = getDangerThreshold(vehicleA.type, vehicleB.type);
  
  if (minSeparation > dangerThreshold * 3) return { score: 0 };
  
  // Risk score: 1.0 = certain collision, 0.0 = safe
  const riskScore = Math.max(0, 1 - (minSeparation / dangerThreshold));
  const adjustedRisk = riskScore * speedFactor(vehicleA.speed, vehicleB.speed);
  
  return {
    score: adjustedRisk,
    minSeparationM: minSeparation,
    timeToClosestS: timeOfMinSep,
    level: riskLevel(adjustedRisk)
  };
}

function projectPosition(vehicle, t) {
  // Simple kinematic projection (straight line)
  const headingRad = vehicle.heading_deg * Math.PI / 180;
  const speedMs = vehicle.speed_kmh / 3.6;
  const distM = speedMs * t;
  
  // Convert to lat/lon delta (approximate for small distances)
  const dLat = (distM * Math.cos(headingRad)) / 111320;
  const dLon = (distM * Math.sin(headingRad)) / (111320 * Math.cos(vehicle.lat * Math.PI / 180));
  
  return { lat: vehicle.lat + dLat, lon: vehicle.lon + dLon };
}

function riskLevel(score) {
  if (score > 0.85) return 'critical';
  if (score > 0.60) return 'high';
  if (score > 0.30) return 'medium';
  return 'low';
}
```

---

## 12. RISK & COLLISION DETECTION LOGIC

### Collision Scenarios Handled

| Scenario | Detection Logic | Alert Type |
|----------|----------------|------------|
| Head-on collision | Heading difference ~180°, closing speed < -20 km/h, projected intersection | CRITICAL |
| Rear-end collision | Same heading, following vehicle closing fast | HIGH |
| T-bone intersection | Perpendicular headings, paths intersect within ~20m, both vehicles moving | CRITICAL |
| Wrong-way driver | Vehicle heading against dominant flow direction in corridor | HIGH |
| Lane change conflict | Lateral position change + nearby vehicle in target lane | MEDIUM |
| Hard brake ahead | IMU event broadcast received from vehicle within 100m ahead | MEDIUM |
| Speeding in zone | Vehicle speed > 1.5× zone limit | INFO |

### Heading Difference Classification

```javascript
const headingDiff = Math.abs(vehicleA.heading - vehicleB.heading) % 360;
const normalizedDiff = headingDiff > 180 ? 360 - headingDiff : headingDiff;

if (normalizedDiff > 150) return 'head_on';        // ~180°
if (normalizedDiff < 30) return 'same_direction';   // ~0°
if (normalizedDiff > 60 && normalizedDiff < 120) return 'perpendicular';
return 'oblique';
```

### False Positive Prevention (CRITICAL)

**Problems to avoid:**
1. Parallel lanes: Two cars driving same direction in adjacent lanes — NOT a collision risk
2. Roundabouts: Cars converging to roundabout then diverging — NOT a straight collision
3. Parking lots: Slow-speed proximity is normal
4. Traffic jams: Bumper-to-bumper slow traffic — NOT a risk

**Mitigations:**
- Speed threshold: Only run full risk calc if at least one vehicle > 15 km/h
- Minimum closing speed: Only alert if closing rate > 5 m/s (18 km/h)
- Alert suppression: If alert fires and clears within 2s without incident, increase confidence threshold for that vehicle pair for next 60s
- User feedback: "Was this alert accurate?" after CRITICAL alerts (optional tap) — feed into model tuning

---

## 13. NOTIFICATION SYSTEM

### When App is Foregrounded (Driving Screen Active)
- Alert overlay appears directly in app
- Audio plays via app (expo-av)
- Haptic feedback via expo-haptics

### When App is Backgrounded (Screen Off)
- Android: Use foreground service notification + full-screen intent
  - Full-screen intent shows alert overlay even on lock screen
  - Requires `USE_FULL_SCREEN_INTENT` permission (Android 14+: needs user grant)
- iOS: Use critical notifications (requires Apple entitlement for emergency apps)
  - Play sound even if phone is on silent
  - Show notification with large text

### Notification Payload (for OS push)
```json
{
  "title": "⚠️ COLLISION WARNING",
  "body": "Vehicle approaching from ahead — 3.2 seconds",
  "android": {
    "channelId": "v2x_critical",
    "priority": "max",
    "fullScreenIntent": true,
    "sound": "collision_alert.wav",
    "vibrationPattern": [0, 300, 200, 300, 200, 300]
  },
  "ios": {
    "sound": {"critical": true, "volume": 1.0, "name": "collision_alert.wav"},
    "interruptionLevel": "critical"
  }
}
```

### Notification Channels (Android)
- `v2x_critical`: CRITICAL alerts — max priority, bypass DND
- `v2x_high`: HIGH alerts — high priority
- `v2x_ambulance`: Ambulance alerts — max priority, bypass DND
- `v2x_info`: Speed zone, proximity — default priority

---

## 14. PERFORMANCE REQUIREMENTS

| Metric | Requirement | How to Achieve |
|--------|-------------|----------------|
| Alert end-to-end latency | < 300ms | WebSocket + Redis pub/sub + direct connection push |
| GPS update frequency | 2 Hz when moving | expo-location with 500ms interval |
| Map render rate | ≥ 30 fps | Mapbox GL native rendering, minimize JS bridge calls |
| Risk engine cycle | Every 500ms | Dedicated Node.js worker, Redis GEO queries |
| App startup time | < 2s cold start | Lazy load non-critical screens |
| Battery usage | < 8% per hour | Adaptive GPS polling, background service optimization |
| Memory usage | < 150MB RAM | Limit map tile cache, clear old telemetry |
| Network data usage | < 10MB per hour driving | Compact telemetry format, binary/MessagePack option |
| WebSocket reconnect | < 3s after disconnect | Exponential backoff starting at 500ms |
| Offline risk calc | Starts within 500ms of disconnect | Pre-loaded cache, local trajectory engine |

---

## 15. SECURITY & PRIVACY

### Authentication
- JWT tokens with 24h expiry, refresh token 30 days
- Tokens stored in expo-secure-store (encrypted keychain/keystore)
- All API calls use `Authorization: Bearer {token}` header
- WebSocket auth on connect via token in first message

### Data Privacy
- Vehicle IDs are pseudonymous: random alphanumeric, NOT linked to name/phone without explicit account creation
- GPS data: retained on server for MAX 30 minutes for live risk calculation, then purged
- Incident data (collision warnings): retained 30 days (anonymized), then purged
- Users can request full data deletion via in-app settings
- No data sold to third parties. Ever. Period.
- Privacy policy displayed during onboarding. Consent required.

### Transport Security
- All connections: TLS 1.3 minimum
- Certificate pinning on mobile app (to prevent MITM)
- WebSocket: WSS only, never WS in production

### Emergency Vehicle Data
- Ambulance/police location data: NOT shared with general public
- Only "ambulance approaching from direction X at distance Y" is shared
- Exact ambulance position never revealed to protect emergency operations

---

## 16. TECH STACK DECISIONS (FINAL)

### Mobile App
- **Framework:** React Native (Expo SDK 52+)
- **Language:** TypeScript (strict mode)
- **Navigation:** React Navigation v7 (stack + bottom tabs)
- **Map:** react-native-maps + Mapbox GL (react-native-mapbox-gl/maps)
- **Location:** expo-location with background location task
- **Sensors:** expo-sensors (accelerometer/gyroscope for IMU)
- **Audio (siren detection):** expo-av (recording) + TensorFlow Lite (react-native-fast-tflite)
- **TTS (voice alerts):** expo-speech
- **Notifications:** expo-notifications with expo-task-manager
- **Secure storage:** expo-secure-store
- **State management:** Zustand (lightweight, no Redux boilerplate)
- **WebSocket client:** Native WebSocket API (already in React Native)
- **Local DB (cache):** expo-sqlite (for offline alert history)
- **UI components:** React Native Paper + custom components
- **Testing:** Jest + React Native Testing Library

### Backend
- **Runtime:** Node.js 20 LTS
- **WebSocket server:** ws library (not Socket.io — more control)
- **HTTP API:** Express.js
- **Database:** PostgreSQL (vehicle registry, accounts) + Redis 7 (geospatial, pub/sub, cache)
- **Geospatial queries:** Redis GEO commands (GEOADD, GEORADIUS)
- **Process management:** PM2 cluster mode
- **Infrastructure:** Docker + docker-compose (dev), Kubernetes (prod)
- **Cloud:** AWS (preferred) — ECS/EKS + ElastiCache (Redis) + RDS (PostgreSQL)
- **CI/CD:** GitHub Actions
- **Monitoring:** Prometheus + Grafana, Sentry for errors

### Why This Stack?
- Expo SDK: Build once, deploy to iOS + Android. Managed workflow for permissions handling.
- Mapbox: Better performance than Google Maps for real-time vehicle rendering. Custom dark map styles.
- Redis GEO: O(log N) nearest neighbor queries. Sub-millisecond. Perfect for real-time geospatial.
- Zustand: Lightweight global state. Easy WebSocket message dispatching to UI.
- TypeScript: Prevent runtime errors in safety-critical code. Required.

---

## 17. IMPLEMENTATION PHASES

### Phase 0: Backend Foundation (Week 1–2)
**DEVELOPER: Do this FIRST. App is useless without backend.**

- [ ] Set up Node.js + Express + WebSocket server
- [ ] Set up Redis with GEO commands
- [ ] Set up PostgreSQL with vehicle registry schema
- [ ] Implement vehicle registration endpoint
- [ ] Implement WebSocket auth flow
- [ ] Implement telemetry ingestion → Redis GEO update
- [ ] Implement basic risk engine (collision pairs)
- [ ] Implement alert broadcasting via WebSocket
- [ ] Deploy to cloud dev environment (AWS EC2 or similar)
- [ ] Write integration test: 10 virtual vehicles, verify alerts triggered correctly

**Verification before proceeding:** Send telemetry from 2 virtual vehicles on collision course. Verify alert received by both within 300ms. If not — FIX BEFORE moving to Phase 1.

---

### Phase 1: Core Mobile App (Week 3–5)

- [ ] Expo project setup, TypeScript config, folder structure
- [ ] Navigation stack setup (Splash → Onboarding → Register → Driving)
- [ ] Vehicle registration screen (UI complete, connected to backend)
- [ ] Real GPS integration (expo-location, foreground service)
- [ ] WebSocket connection + auth (Zustand store for connection state)
- [ ] Telemetry publishing loop (adaptive rate)
- [ ] Map screen with my vehicle arrow
- [ ] Nearby vehicles rendering on map (from WebSocket messages)
- [ ] Basic alert overlay (visual only, no audio yet)
- [ ] Background location task setup

**Verification before proceeding:** Install app on real Android phone. Drive 500m. Confirm telemetry appears on ops dashboard. Open second phone, drive toward first, verify COLLISION_WARNING alert appears on both phones within 500ms.

---

### Phase 2: Alert Polish + Audio (Week 6–7)

- [ ] Alert level system (CRITICAL/HIGH/MEDIUM/INFO overlays)
- [ ] Audio alerts (expo-av, different sounds per level)
- [ ] TTS voice alerts (expo-speech, English + Hindi)
- [ ] Haptic feedback
- [ ] OS notifications (foreground service notification, lock screen alerts)
- [ ] Full-screen intent on Android (CRITICAL alerts)
- [ ] Alert history screen
- [ ] Map improvements: vehicle type icons, heading arrows, predicted path lines

**Verification:** Put phone face-down, screen locked. Trigger collision scenario. Verify full-screen alert appears and audio plays WITHOUT unlocking phone.

---

### Phase 3: Ambulance Detection (Week 8–9)

- [ ] Method A: Emergency vehicle registry in backend
- [ ] Backend ambulance alert broadcast logic
- [ ] Ambulance alert screen (UI: amber overlay, direction compass, ETA)
- [ ] Method B: Audio siren detection
  - [ ] Source/train TensorFlow Lite model for Indian ambulance sirens
  - [ ] Integrate react-native-fast-tflite
  - [ ] Implement 200ms audio sampling with 3s interval
  - [ ] Test with actual ambulance siren recordings
- [ ] Multi-ambulance handling
- [ ] Ambulance corridor feature (visual only, no dispatch integration yet)

**Verification:** Play ambulance siren audio file near phone microphone while driving. Verify app detects within 3 audio cycles (9 seconds max) and shows ambulance alert screen.

---

### Phase 4: Unique Features (Week 10–11)

- [ ] IMU event detection (hard brake, sharp swerve) via expo-sensors
- [ ] Hazard broadcast to server (swarm safety)
- [ ] Hazard reception and display on map
- [ ] Smart speed zone awareness (OpenStreetMap speed limit parsing)
- [ ] Offline corridor mode (local trajectory engine, last-known-position cache)
- [ ] Night vision mode (ambient light sensor + time-based)

---

### Phase 5: Fleet Dashboard (Week 12)

- [ ] Fleet ops dashboard screen (mobile version of prototype Module 04)
- [ ] Fleet manager login flow
- [ ] All vehicles on map view
- [ ] Alert feed and risk analytics
- [ ] Export data (CSV)

---

### Phase 6: Testing, Polish & Launch Prep (Week 13–14)

- [ ] Full E2E testing (see Section 18)
- [ ] Performance profiling (battery, memory, latency)
- [ ] Security audit
- [ ] Privacy policy + consent flow
- [ ] App Store / Google Play submission prep
- [ ] Beta TestFlight/Google Play beta testing with 20 volunteer drivers
- [ ] Fix bugs from beta, re-test
- [ ] Production deployment

---

## 18. TESTING REQUIREMENTS

### Unit Tests (Required for all modules)
- Trajectory risk calculator: Test with 20 defined scenarios (head-on, parallel, perpendicular, etc.)
- Alert prioritization logic: Test all level transitions
- GPS Kalman filter: Test noise reduction
- Siren detection model: Test with 50 audio samples (25 siren, 25 non-siren)

### Integration Tests
- WebSocket connection lifecycle (connect, auth, telemetry, alert, disconnect, reconnect)
- Redis GEO queries for 1000 virtual vehicles
- Risk engine throughput: verify 1000 vehicles × 500ms cycle < 200ms computation time

### End-to-End Field Tests (Real Vehicles)

**Test T-01: Head-on collision warning**
- Two cars approaching each other at 60 km/h each
- Verify both receive CRITICAL alert when projected TTC < 5s
- Measure actual alert latency (target < 300ms)

**Test T-02: Intersection warning**
- Two cars approaching perpendicular intersection
- Verify both receive HIGH alert
- Measure false positive rate (10 real intersections, safe passes)

**Test T-03: Ambulance siren detection**
- Play ambulance siren on speaker at 1m from phone
- Verify detection within 9 seconds
- Test at 5m, 10m (expect detection failure at >15m — acceptable)

**Test T-04: Background operation**
- App backgrounded, screen off
- Trigger CRITICAL alert scenario
- Verify full-screen notification appears, audio plays

**Test T-05: Network disconnect (offline mode)**
- Cut mobile data during active session with nearby vehicle
- Verify "NETWORK LOST" banner appears
- Verify continued risk calculations for 15s using cached data

**Test T-06: Battery usage**
- Drive 1 hour with app active
- Measure battery % consumed
- Must be < 8% on a 4000mAh battery

### Acceptance Criteria
- All T-0x tests pass 3 out of 3 runs
- Zero crashes in 10 hours of continuous driving
- Alert false positive rate < 5% (1 in 20 alerts is not a real hazard)
- Alert false negative rate < 1% (miss rate for real collision scenarios)

---

## 19. KNOWN ISSUES FROM PROTOTYPE TO FIX

> **Developer: Read every item below. These are bugs and gaps from the prototype that MUST NOT appear in the product.**

1. **BUG: Collision warning text hardcoded** — "72m in 0.0s" is clearly a calculation error. Time cannot be 0.0s. The TTC formula divides by closing speed but doesn't handle the case where closing speed is near zero. FIX: Guard division by zero, minimum TTC display = "< 1s" for very close vehicles.

2. **BUG: Alert feed shows same alert twice** — Both VH001 and VH002 show identical "72m in 0.0s" alerts from the same time. These are duplicates. FIX: Deduplicate alerts by (vehicle_pair_hash, time_window_5s).

3. **GAP: No real GPS** — Prototype uses simulated GPS (hardcoded Delhi coordinates + random walk). Product MUST use real device GPS. Simulation mode only for testing/demo, toggled by a DEV flag.

4. **GAP: No persistent credentials** — Prototype loses vehicle registration on page refresh. FIX: Store in AsyncStorage + encrypted secure store.

5. **GAP: No iOS support** — Prototype is web-only. Product must be native iOS + Android.

6. **GAP: No audio alerts** — Prototype has no sound. All CRITICAL and HIGH alerts must have audio.

7. **BUG: WS URL hardcoded to localhost** — `ws://127.0.0.1:8080` in status bar. FIX: Environment-variable driven configuration. Debug/staging/production URLs configurable.

8. **GAP: Risk score stuck at 0.40** — The risk score history line chart shows static 0.40 in all frames. The risk engine is not updating the chart. FIX: Real-time risk score must feed into the history chart at 1Hz.

9. **GAP: "CRITICAL — 4" counts don't clear** — Alert type distribution shows "collision warn: 4" and never resets. FIX: Counts should reset per session or have a rolling window.

10. **UX ISSUE: Web dashboard not usable while driving** — Module 04 has too much information density for a driver. Product should separate driver view (clean, large text) from ops view (data-dense).

11. **GAP: No ambulance support** — Build per Section 7.

12. **GAP: No voice/TTS** — Build per Section 5 (F-05).

13. **GAP: Map has no vehicle type differentiation** — All vehicles show same blue arrow. FIX: Different icons for car/truck/bike/ambulance.

14. **SECURITY GAP: No authentication** — Any client can connect and send telemetry as any vehicle ID. FIX: JWT auth on WebSocket connect.

15. **GAP: No offline mode** — WebSocket disconnect = complete silence. FIX: Implement offline corridor mode per U-04.

---

## 20. DEFINITION OF DONE

The product is DONE when ALL of the following are true:

- [ ] App installs cleanly on Android 10, Android 13, iOS 16 without errors
- [ ] GPS tracking works in background (screen off) for 60 minutes without killing
- [ ] Collision warning fires on TWO real phones in collision scenario within 300ms
- [ ] Ambulance siren detection works at 5m distance within 9 seconds
- [ ] App shows correct direction arrow for ambulance (behind/ahead/left/right)
- [ ] All alerts visible on lock screen (Android full-screen intent, iOS critical notification)
- [ ] Audio plays over Spotify/music when CRITICAL alert fires
- [ ] Battery usage < 8%/hour on real device
- [ ] App does not crash for 2 hours continuous driving
- [ ] Zero false alerts during 10 normal intersection passes
- [ ] Fleet ops view shows all registered vehicles on map
- [ ] All text is readable in direct sunlight (contrast ratio > 4.5:1)
- [ ] App passes Android lint + iOS build without warnings
- [ ] All unit tests pass (>90% coverage on core modules)
- [ ] Privacy policy displayed, consent stored
- [ ] Data deletion works (test: register, create alerts, delete account, verify DB purge)
- [ ] Network disconnect handled gracefully (no crash, offline mode activates)
- [ ] App submitted to Google Play beta track
- [ ] README with full setup instructions (backend + frontend) verified by a different developer

---

## APPENDIX A: FOLDER STRUCTURE

```
v2x-guardian/
├── app/                          # React Native (Expo) app
│   ├── src/
│   │   ├── screens/
│   │   │   ├── SplashScreen.tsx
│   │   │   ├── OnboardingScreen.tsx
│   │   │   ├── RegistrationScreen.tsx
│   │   │   ├── DrivingScreen.tsx       # PRIMARY SCREEN
│   │   │   ├── AlertScreen.tsx
│   │   │   ├── AmbulanceScreen.tsx
│   │   │   ├── AlertHistoryScreen.tsx
│   │   │   ├── SettingsScreen.tsx
│   │   │   └── FleetDashboardScreen.tsx
│   │   ├── components/
│   │   │   ├── MapView/
│   │   │   ├── AlertOverlay/
│   │   │   ├── AmbulanceAlert/
│   │   │   ├── VehicleMarker/
│   │   │   └── NearbyVehicleList/
│   │   ├── services/
│   │   │   ├── websocket.service.ts
│   │   │   ├── gps.service.ts
│   │   │   ├── imu.service.ts
│   │   │   ├── sirenDetection.service.ts
│   │   │   ├── alertAudio.service.ts
│   │   │   └── tts.service.ts
│   │   ├── store/
│   │   │   ├── vehicleStore.ts          # Zustand
│   │   │   ├── alertStore.ts
│   │   │   └── networkStore.ts
│   │   ├── utils/
│   │   │   ├── trajectory.ts            # Client-side risk calc
│   │   │   ├── geo.ts                   # Haversine, bearing
│   │   │   └── constants.ts
│   │   └── tasks/
│   │       ├── backgroundLocation.task.ts
│   │       └── backgroundTelemetry.task.ts
│   ├── assets/
│   │   ├── sounds/
│   │   │   ├── collision_critical.wav
│   │   │   ├── collision_high.wav
│   │   │   └── ambulance_alert.wav
│   │   └── models/
│   │       └── siren_detector.tflite
│   └── app.json
│
├── backend/                      # Node.js backend
│   ├── src/
│   │   ├── websocket/
│   │   │   ├── gateway.ts              # WS server
│   │   │   └── connectionManager.ts
│   │   ├── risk/
│   │   │   ├── engine.ts               # Main risk calculation loop
│   │   │   ├── trajectory.ts           # Path intersection algorithm
│   │   │   └── alertGenerator.ts
│   │   ├── geo/
│   │   │   ├── redis.geo.ts            # GEORADIUS queries
│   │   │   └── geohash.ts
│   │   ├── api/
│   │   │   ├── routes/
│   │   │   ├── middleware/
│   │   │   └── server.ts
│   │   └── db/
│   │       ├── postgres.ts
│   │       └── redis.ts
│   ├── tests/
│   └── docker-compose.yml
│
└── docs/
    ├── V2X_GUARDIAN_PRD.md         # THIS FILE
    ├── API_REFERENCE.md
    └── DEPLOYMENT_GUIDE.md
```

---

## APPENDIX B: ENVIRONMENT VARIABLES

```bash
# Backend
NODE_ENV=production
PORT=8080
WS_PORT=8081
REDIS_URL=redis://localhost:6379
DATABASE_URL=postgresql://user:pass@localhost:5432/v2xguardian
JWT_SECRET=<256-bit-random>
JWT_EXPIRY=86400
CORS_ORIGINS=https://v2xguardian.com,capacitor://localhost

# App (app.config.js / .env)
EXPO_PUBLIC_WS_URL=wss://api.v2xguardian.com/ws
EXPO_PUBLIC_API_URL=https://api.v2xguardian.com
EXPO_PUBLIC_DEMO_MODE=false
EXPO_PUBLIC_MAPBOX_TOKEN=pk.eyJ1...
```

---

*Document ends. Total sections: 20 + 2 appendices.*
*This PRD is complete and self-contained. No ambiguity should remain.*
*When in doubt: build the safer/more conservative option. This app is safety-critical.*
*— V2X Guardian Product Team, May 2026*
