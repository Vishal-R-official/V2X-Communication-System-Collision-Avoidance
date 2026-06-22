# PRD-03: Alert System & Anti-Fatigue Engine

## Overview
**Project:** V2X Shield — Software-only Vehicle-to-Everything Safety System  
**Module:** Alert Delivery & UX  
**Priority:** P0 (Core safety feature — poor alerts = abandoned app OR dangerous distraction)  
**Estimated Effort:** 2–3 weeks (1 mobile engineer + 1 UX designer)

---

## Problem Statement

The current spec defines alerts (collision warnings, hazard notices) but has no rules for:
- Alert priority / severity levels
- Throttling — what happens when 5 alerts fire in 10 seconds?
- Alert modality (sound, vibration, visual)
- Distinguishing "imminent danger" from "heads up" notifications

Without this, the app will either overwhelm drivers with beeps (alarm fatigue → app uninstall) or deliver critical warnings mixed in with minor notices (driver ignores them all).

---

## Goals

- Define a tiered alert severity system
- Implement throttling / cooldown logic to prevent alarm fatigue
- Deliver alerts through appropriate sensory channels based on severity
- Allow user customization of alert sensitivity

---

## Non-Goals

- AR / HUD overlay alerts (future work)
- In-car native speaker integration (Android Auto / CarPlay — separate PRD)
- Alert content translation / localization (separate track)

---

## Functional Requirements

### FR-01: Alert Severity Tiers

| Tier | Name | Risk Score | Example | Response Needed |
|---|---|---|---|---|
| 1 | **Critical** | > 0.9 | Collision imminent in < 2 seconds | Immediate action |
| 2 | **Warning** | 0.6–0.9 | Vehicle merging into your lane | Awareness + slow down |
| 3 | **Advisory** | 0.3–0.6 | Vehicle ahead braking hard | Increased attention |
| 4 | **Info** | < 0.3 | Congestion ahead in 500m | Informational only |

### FR-02: Alert Modalities by Tier

| Tier | Audio | Vibration | Visual |
|---|---|---|---|
| Critical | Loud repeating tone (3× beep) | Long strong burst | Full-screen red overlay with large icon + text |
| Warning | Single loud tone | Medium pulse | Amber banner slides from top (auto-dismisses in 5s) |
| Advisory | Soft chime | Short tap | Small toast notification |
| Info | None (optional soft sound in settings) | None | Map badge / dot update only |

All tones must be distinct and recognizable even without looking at the screen.

### FR-03: Cooldown / Throttle Rules

To prevent alarm fatigue:

- **Same alert type from same source:** 8-second cooldown (e.g., don't re-alert "vehicle ahead braking" every 500ms)
- **Critical alerts:** No cooldown — always fire immediately. But deduplicate by source vehicle_id within 2 seconds.
- **Total alert cap:** Max **3 non-critical alerts per 15-second window** per alert type
- **Alert queue:** If a new alert arrives while a Critical alert is displaying, queue it and show after dismissal (max queue size: 3)

### FR-04: Contextual Alert Suppression

Automatically suppress or downgrade alerts in these contexts:

| Context | Behavior |
|---|---|
| Speed < 5 km/h (parked/crawling) | Suppress all except Critical |
| Speed > 120 km/h on known highway | Suppress all Info alerts |
| Do Not Disturb active (OS-level) | Suppress audio; keep visual for Critical only |
| Bluetooth headset connected | Route audio alert to headset |
| Night mode (22:00–06:00 local time) | Reduce audio volume by 30% for non-critical |

### FR-05: Alert Sensitivity Settings

User-controllable slider in Settings screen:

```
Alert Sensitivity:  [ Minimal ] ---- [●] ---- [ Maximum ]
                         ↑                          ↑
                   Critical only            All tiers active
```

Three presets:
- **Minimal:** Only Critical alerts
- **Balanced (default):** Critical + Warning
- **Maximum:** All four tiers

Show a brief preview sound/animation when user changes the setting.

### FR-06: Alert History Log

- Keep a local log of last 50 alerts (type, timestamp, risk score, my speed, source vehicle distance)
- Accessible from Settings → Alert History
- Each entry shows: time, alert type, brief description
- Useful for: user trust building, debugging, and future ML training data

---

## Non-Functional Requirements

- Critical alert must reach driver screen within **200ms** of server dispatch
- Audio alert must play even when phone is on silent (use `AVAudioSession` category `.playback` on iOS; `AudioManager.STREAM_ALARM` on Android)
- Visual alert must be legible in direct sunlight (contrast ratio ≥ 7:1)
- Alert rendering must not drop below 60fps on reference devices

---

## Alert Payload Schema

Server → client alert message:

```json
{
  "alert_id": "uuid-v4",
  "type": "collision_warning",
  "tier": 1,
  "risk_score": 0.94,
  "message": "Vehicle approaching from left at high speed",
  "source_vehicle_distance_m": 45,
  "time_to_impact_s": 1.8,
  "timestamp": "2026-05-10T10:00:01Z",
  "expires_at": "2026-05-10T10:00:05Z"
}
```

`expires_at` — client must discard alerts past this time (prevents stale alerts from queuing)

---

## Acceptance Criteria

- [ ] Critical alert displays within 200ms of receipt on reference devices
- [ ] Cooldown logic prevents duplicate alerts (tested with 10 rapid identical alerts)
- [ ] Audio plays correctly on silent mode (iOS + Android)
- [ ] Sensitivity slider correctly filters alerts at each level (unit tested)
- [ ] Alert history stores last 50 entries and persists across app restarts
- [ ] Expired alerts are discarded and not shown
- [ ] Screen contrast ratio meets 7:1 minimum (verified with accessibility audit tool)

---

## Open Questions

1. Should critical alerts vibrate even if vibration is disabled in phone settings? (Safety override — user research needed)
2. Do we need a "test alert" button in settings for user onboarding?
3. Should Info-tier alerts be opt-in rather than opt-out?

---

## Dependencies

- PRD-06 (Risk Engine) — risk_score and tier values come from this module
- PRD-04 (Map & UI) — visual alert overlays rendered in the map screen
- PRD-08 (Onboarding) — alert preferences set during first-run flow
