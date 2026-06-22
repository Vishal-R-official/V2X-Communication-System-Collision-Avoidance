# V2X Shield — PRD Index & Agent Assignment Guide

## Project Overview
**V2X Shield** is a software-only Vehicle-to-Everything (V2X) safety system that runs on existing smartphones and cloud services. It continuously shares vehicle telemetry (GPS, speed, heading) via mobile networks to detect nearby vehicles, hazards, and collision risks in real time.

---

## How to Use These PRDs with AI Agents

Each PRD is self-contained and designed to be assigned to a **single focused agent task**. Each file contains:
- Clear problem statement
- Functional requirements (FR-XX)
- Acceptance criteria (testable, checkbox format)
- Dependencies on other PRDs (for agent context)
- Open questions (for agent to flag or resolve)

**Recommended agent workflow:**
1. Assign one PRD per agent session
2. Feed the relevant dependency PRDs as context (listed at bottom of each PRD)
3. Ask the agent to: implement / scaffold / test / review the module
4. Use acceptance criteria as the agent's definition of done

---

## PRD Registry

| # | File | Module | Priority | Est. Effort | Key Dependencies |
|---|---|---|---|---|---|
| 01 | `PRD-01-adaptive-telemetry-battery.md` | Telemetry Engine | P0 | 3–4 weeks | PRD-02, PRD-05 |
| 02 | `PRD-02-offline-fallback.md` | Connectivity Resilience | P0 | 3–4 weeks | PRD-01, PRD-06, PRD-07 (Security) |
| 03 | `PRD-03-alert-system.md` | Alert Delivery & UX | P0 | 2–3 weeks | PRD-06, PRD-04, PRD-08 (Onboarding) |
| 04 | `PRD-04-map-ui-visualization.md` | Map & UI Layer | P0 | 4–5 weeks | PRD-03, PRD-02, PRD-01 |
| 05 | `PRD-05-crash-detection-sos.md` | Crash Detection & SOS | P1 | 3–4 weeks | PRD-01, PRD-02 |
| 06 | `PRD-06-risk-engine.md` | Risk Prediction Engine | P0 | 4–5 weeks | PRD-02, PRD-03, PRD-01 |
| 07 | `PRD-07-hazard-reporting.md` | Community Safety | P1 | 3–4 weeks | PRD-03, PRD-04, PRD-02 |
| 08 | `PRD-08-safety-score-gamification.md` | Engagement & Retention | P2 | 3 weeks | PRD-01, PRD-05, PRD-07 |
| 09 | `PRD-09-onboarding-permissions.md` | First-Run Experience | P0 | 2 weeks | PRD-03, PRD-05, PRD-08 |
| 10 | `PRD-10-fleet-dashboard.md` | B2B Fleet Portal | P1 | 5–6 weeks | PRD-08, PRD-05, PRD-07 |

---

## Build Order (Recommended)

```
Phase 1 — Foundation (P0 modules, build first):
  PRD-09 → PRD-01 → PRD-06 → PRD-03 → PRD-04

Phase 2 — Safety Features (P1 modules):
  PRD-02 → PRD-05 → PRD-07

Phase 3 — Growth & B2B (P2 + revenue):
  PRD-08 → PRD-10
```

---

## Shared Vocabulary

| Term | Definition |
|---|---|
| Telemetry | JSON payload: vehicle_id, timestamp, location, speed, heading |
| Alert Tier | 1 (Critical) / 2 (Warning) / 3 (Advisory) / 4 (Info) — see PRD-03 |
| Risk Score | 0.0–1.0 float from risk engine — see PRD-06 |
| Hazard | User-reported static road condition — see PRD-07 |
| Safety Score | Weekly 0–100 driver behavior score — see PRD-08 |
| P2P Mode | Bluetooth/Wi-Fi Direct local alerts without internet — see PRD-02 |
| Fleet | Group of vehicles managed by a B2B operator — see PRD-10 |

---

## Technical Stack Reference

| Layer | Technology |
|---|---|
| Mobile (Android) | Kotlin / React Native |
| Mobile (iOS) | Swift / React Native |
| Backend | Node.js or Python (FastAPI) |
| Message Broker | MQTT (AWS IoT Core / Mosquitto) |
| Stream Processing | Apache Kafka + Beam, or AWS Kinesis |
| Database | MongoDB or DynamoDB |
| Map Provider | Mapbox GL |
| Cloud | AWS (primary), multi-region |
| Road Data | OpenStreetMap (Overpass API) |
| SMS (SOS) | Twilio |

---

## Cross-Cutting Concerns (Apply to All PRDs)

### Security
- All API calls authenticated via JWT or X.509 device cert
- All transport over TLS 1.3
- Vehicle IDs are pseudonymous (UUID, not personally identifiable)

### Privacy
- Minimum data collection principle — only what's needed for safety
- GDPR + India DPDP Act compliance required
- Users can delete all data via Settings → Delete My Data

### Performance Baseline
- Alert delivery end-to-end: ≤ 200ms
- Telemetry ingestion: support 10,000 concurrent vehicles
- App launch to map visible: ≤ 3 seconds
