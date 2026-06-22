# PRD-05: Crash Detection & SOS / Emergency Response

## Overview
**Project:** V2X Shield — Software-only Vehicle-to-Everything Safety System  
**Module:** Safety — Crash Detection & Emergency Alert  
**Priority:** P1 (High value safety feature, strong retention driver)  
**Estimated Effort:** 3–4 weeks (1 mobile engineer + backend support)

---

## Problem Statement

The current system is **pre-collision only** — it warns before an incident. There is no response for when a crash has actually occurred. An automatic post-crash SOS feature would:

- Potentially save lives by notifying emergency contacts faster
- Differentiate V2X Shield from basic navigation apps
- Generate significant press / word-of-mouth (similar to Apple's Crash Detection feature)

Apple introduced crash detection in iPhone 14 (2022). Android has similar IMU access. V2X Shield can implement this without any special hardware.

---

## Goals

- Detect high-probability crash events using phone IMU (accelerometer + gyroscope)
- Automatically notify pre-set emergency contacts with location
- Broadcast crash alert to nearby V2X Shield users via cloud (and P2P)
- Provide a cancellation window to prevent false-alarm notifications

---

## Non-Goals

- Automatic call to emergency services (112/911) — requires deep OS integration; Phase 2
- Airbag sensor or CAN bus integration
- Medical advice or triage

---

## Functional Requirements

### FR-01: Crash Event Detection via IMU

**Trigger Conditions (ALL must be true for a crash event):**

1. **Sudden deceleration:** ΔV > 35 km/h within 500ms (equivalent to hitting a wall at ~35 km/h delta)
   - Read from: accelerometer (≥ 100Hz sampling for accuracy)
   - Raw G-force threshold: > 2.5G along primary axis

2. **Post-impact motion:** After the deceleration spike, device must show chaotic/random motion (tumbling) OR go completely still (consistent with car stopping abruptly)

3. **Pre-condition:** Vehicle speed before impact > 20 km/h (eliminates parking lot bumps)
   - Speed sourced from GPS/telemetry, not IMU

4. **Not already dismissed:** No active navigation brake event in last 2 seconds (PR-01 event trigger must not cause false positives)

**Confidence Levels:**
| G-Force Spike | Speed Before | Confidence |
|---|---|---|
| 2.5–4G | 20–50 km/h | Medium (50–70%) |
| > 4G | > 50 km/h | High (> 85%) |
| > 6G | Any | Critical (> 95%) |

Only Medium+ confidence triggers the SOS flow.

### FR-02: Cancellation Window (Anti-False-Alarm)

After crash detection:

1. **Immediately:** Play a distinct alert sound + vibrate (NOT the regular alert sounds)
2. **Show full-screen countdown screen:**
   ```
   ┌─────────────────────────────┐
   │  🚨 CRASH DETECTED          │
   │                             │
   │  Are you okay?              │
   │                             │
   │       [ 15 ]                │  ← Countdown in seconds
   │                             │
   │  [ I'M OKAY — CANCEL ]      │  ← Large green button
   │                             │
   │  Notifying contacts in 15s  │
   └─────────────────────────────┘
   ```
3. **If user taps "I'M OKAY":** Cancel the SOS. Log the false positive for model improvement.
4. **If countdown reaches 0 OR no interaction for 15s:** Proceed to FR-03.

Countdown is **15 seconds default**, user-configurable to 10–30 seconds in settings.

### FR-03: Emergency Contact Notification

When SOS fires:

1. **In-app notification** sent to pre-configured emergency contacts who also have V2X Shield
2. **SMS fallback:** Send SMS (via Twilio or similar) to emergency contact numbers with:
   ```
   V2X Shield ALERT: [User Name] may have been in a crash.
   Last known location: https://maps.google.com/?q=12.9716,80.2444
   Time: 10:05 AM, May 10, 2026
   Reply CALL to initiate a call back to their number.
   ```
3. **Cloud broadcast:** Publish crash event to nearby vehicles (within 1km) as a Tier 2 Advisory: *"Possible crash reported ahead — approach carefully"*

### FR-04: Emergency Contacts Setup

In Settings → Emergency Contacts:
- Add up to 3 contacts (name + phone number)
- Optional: if contact also has V2X Shield, link accounts for in-app alert
- Test alert button: sends a "this is a test" message to verify setup
- Required during onboarding (soft prompt, not mandatory)

### FR-05: Post-Crash Data Snapshot

Immediately upon crash detection, capture and securely store:
- Last 30 seconds of telemetry (speed, heading, location)
- IMU data snapshot (5 seconds before + 5 seconds after)
- Timestamp and location of crash point

This data:
- Is stored locally encrypted
- User can choose to share with insurance or authorities
- Is NOT automatically uploaded to server (privacy default)
- Can be exported as a PDF report (future feature)

---

## Non-Functional Requirements

- Crash detection algorithm must run entirely on-device (no round-trip to server for detection)
- False positive rate target: < 5% in simulated tests (pothole, speed bump, car wash)
- Detection latency: < 500ms from G-force event to countdown screen
- SOS SMS delivery: ≤ 10 seconds from trigger to SMS sent

---

## Test Scenarios

| Scenario | Expected Result |
|---|---|
| Simulated crash (phone dropped hard on surface) | Should NOT trigger (below speed pre-condition) |
| Speed bump at 60 km/h | Should NOT trigger (G-force spike too brief) |
| Hard brake from 80 → 10 km/h | Should NOT trigger (deceleration spread over 2+ seconds) |
| Simulated 35 km/h wall impact (test rig) | SHOULD trigger with Medium confidence |
| Phone thrown while driving simulation | SHOULD trigger if pre-speed condition met |

---

## Acceptance Criteria

- [ ] Crash detection fires correctly in 4/5 simulated high-G test cases
- [ ] False positive rate < 5% across 100 test drives with speed bumps / hard brakes
- [ ] Cancellation window cancels SOS reliably when tapped within 15s
- [ ] SMS delivered to emergency contact within 10 seconds of trigger
- [ ] Cloud crash advisory delivered to nearby vehicles within 3 seconds
- [ ] Post-crash data snapshot saved locally (verified by extracting from test device)
- [ ] Feature works correctly when phone screen is off / locked

---

## Open Questions

1. Should we auto-dial emergency services (112) after 30s of no cancel? (Legal review needed — varies by country)
2. GDPR: is IMU + location post-crash data considered "special category" sensitive data?
3. What G-force thresholds work for motorcycles vs cars vs trucks — should this be vehicle-type configurable?

---

## Dependencies

- PRD-01 (Adaptive Telemetry) — speed pre-condition and event trigger integration
- PRD-02 (Offline Fallback) — SOS SMS must work offline (direct SMS, not cloud)
- PRD-07 (Security & Privacy) — post-crash data storage encryption
- PRD-08 (Onboarding) — emergency contact setup during first-run
