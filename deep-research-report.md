# Executive Summary  
We are building a **software-only Vehicle-to-Everything (V2X) safety system** that runs on existing smartphones and cloud services (no new hardware).  It continuously shares vehicle telemetry (GPS, speed, heading) via mobile networks and a central server to detect nearby vehicles, hazards and collision risks in real time.  A companion mobile app provides the user interface and acts as a network node.  The system is designed for low-cost deployment and rapid scaling, using MQTT/WebSocket messaging, cloud stream processing, and modern AI-based UI design tools. 

**One-line summary:** A smartphone-based V2X safety service that uses cellular/cloud networking (MQTT, WebSockets) and AI-driven design tools to warn drivers of collisions and hazards in real time, all without special hardware.

## Vision & Goals  
- **Improve road safety:** Alert drivers of nearby vehicles, dangerous maneuvers, or hazards faster than human reaction time, reducing collisions.  
- **Software-only solution:** Use existing smartphone sensors (GPS, IMU) and mobile connectivity; no need for DSRC radios or dedicated V2X hardware.  
- **Real-time operation:** Ensure latency under ~200ms for critical alerts (AWS IoT cites ~200ms round-trip for ultra-low-latency vehicular commands【14†L51-L55】).  
- **Scalable, deployable immediately:** Leverage cloud messaging and storage (e.g. AWS, Azure, GCP) and smartphone app distribution to reach many users quickly.  
- **User-friendly UI:** Provide a clear, minimal-distraction interface (using tools like Google’s Stitch AI【21†L309-L312】) for live maps and overlay alerts.  
- **Privacy & compliance:** Process as much data on-device as possible and anonymize personal data, following privacy-by-design guidelines【35†L71-L79】【35†L155-L159】.  

## System Architecture  

- **In-Car Module:** Runs on an in-vehicle device (infotainment system or passenger smartphone). It collects GPS, speed, heading (optionally IMU) and sends updates to the cloud. It also receives alerts (collision warnings, etc.) from the cloud and displays or sounds them to the driver. This module effectively treats the car as an IoT device.  

- **Mobile App (Companion):** Acts as both a *UI* and a *network node*. It shows the driver a real-time map with nearby vehicles and alerts, and also shares its own telemetry with the cloud. It connects via the phone’s cellular (or Wi-Fi) data connection.  

- **Cloud/Backend:** A central message broker and processing layer. It ingests all vehicles’ telemetry (via MQTT or HTTPS), identifies nearby vehicles, computes collision risk, and broadcasts alerts. It uses scalable components (e.g. message queues, stream processors, databases). Technologies like Apache Kafka, Beam, and MongoDB have been shown to handle millions of vehicle messages in real time【3†L71-L80】.  

- **Data Flows:**  
  1. **Telemetry Upload:** Every X seconds (e.g. 1–5s), the car module sends a JSON payload with `{vehicle_id, timestamp, latitude, longitude, speed, heading}` to the cloud via MQTT or HTTPS.  
  2. **Cloud Processing:** The backend subscribes to all telemetry streams (via MQTT broker or HTTP endpoints). It stores them and compares positions of all nearby vehicles within a time window. A risk engine evaluates potential collision (e.g. path intersection with speeds) to determine alert conditions.  
  3. **Alert Distribution:** If a hazard is detected (e.g. two vehicles on collision course), the cloud pushes an alert to affected vehicles. This can be done via MQTT topics or WebSocket connections (for low-latency push). The mobile app or car UI receives the alert and notifies the driver.  

- **Communication Protocols:** We plan to use MQTT (publish/subscribe) for telemetry because it’s lightweight and supports QoS and offline buffering【9†L443-L451】. For UI updates and direct alerts, WebSockets (or push notifications) suit the mobile/web environment. The two can be bridged: e.g. telemetry in via MQTT to a broker, alerts out via WebSockets to apps, possibly by forwarding MQTT messages to WebSocket clients【9†L533-L542】.  

- **Message Formats:** Use JSON for simplicity and web compatibility. Each message example:  
  ```json
  {
    "vehicle_id": "ABC123",
    "timestamp": "2026-04-27T20:30:00Z",
    "location": {"lat": 37.7749, "lon": -122.4194},
    "speed": 55.0,
    "heading": 87.5
  }
  ```  
  Alerts might carry a type and message, e.g. `{"type":"collision_warning","message":"Vehicle ahead braking hard"}`.  

- **Latency/Throughput:** We aim for alerts within a few hundred milliseconds of detection. System must handle bursts of data from many vehicles (e.g. 1000s of messages per second). The cited I2X infrastructure demo handled 3.4M vehicle msgs/day with Kafka/Beam/Mongo【3†L71-L80】, suggesting our use of similar cloud streaming can meet high-throughput demands.  

## Module Specifications  

### In-Car Software Module  
- **Role:** Sense local vehicle state and participate in V2X network.  
- **Inputs:** GPS location, speedometer, heading (from vehicle CAN or phone sensors), optionally accelerometer.  
- **Functions:**  
  - Read sensors (~1–5 Hz).  
  - Detect imminent collision via onboard logic (optional local processing).  
  - Send telemetry to cloud (e.g. `POST /telemetry` or publish MQTT). Example pseudocode:  
    ```python
    location = getGPS()
    payload = {vehicle_id, ts, location, speed, heading}
    mqtt.publish("telemetry/updates", json.dumps(payload))
    ```  
  - Receive alerts (via MQTT subscribe or WebSocket) and present to driver (audio beep or HUD icon).  
- **Platform:** Could run on Android Auto/Apple CarPlay host, or on a connected smartphone. *Note:* direct integration with CarPlay/Android Auto is complex (see *Unknowns* below). Likely start as a normal Android/iOS app in driving mode.  

### Mobile App (Companion)  
- **Role:** Acts as driver’s interface and network participant.  
- **Features:**  
  - Map view of current position and nearby vehicles (with pins or icons).  
  - Overlay critical alerts (e.g. “Collision ahead in 2s!”) with priority cues.  
  - Settings (alert thresholds, appearance).  
- **Network:** Maintains connection to cloud (via MQTT over TLS or a WebSocket). Subscribes to its `vehicle_id` topic for alerts. Periodically (e.g. every second) publishes its telemetry.  
- **UI Tools:** We are prototyping UI with Google’s **Stitch** AI design tool【21†L309-L312】, which can convert text prompts to high-fidelity interfaces. For example, a prompt *“show map with nearby cars and overlay warning banners”* could produce a working mockup【21†L309-L312】.  
- **OS Specifics:** Needs background location permission (Android: `ACCESS_BACKGROUND_LOCATION`, iOS: “Always” authorization). For battery, we’ll use efficient location (e.g. passive or reduced accuracy when possible).  

### Cloud Backend  
- **Responsibilities:** Ingest telemetry, compute proximity/clashes, manage device registry, distribute alerts, store historical data for analytics.  
- **Components:**  
  - **Message Broker/Queue:** Use MQTT broker (e.g. AWS IoT Core or Azure IoT Hub) or Kafka topics for telemetry ingestion. AWS IoT Core can handle millions of devices; example pricing: ~$0.08 per 1e6 connection-minutes and $1 per 1e6 messages【41†L273-L282】【41†L299-L307】.  
  - **Stream Processing:** A service (AWS Lambda, Kinesis/Dataflow, or Apache Beam) subscribes to telemetry streams to compute nearby vehicles and risk. It correlates each vehicle’s path with others (within ~500m) to see if their projected paths intersect unsafely.  
  - **Database:** A time-series or NoSQL DB (like DynamoDB/Cosmos or MongoDB) stores recent telemetry and user/device info. The cited architecture used MongoDB for storage【3†L71-L80】.  
  - **API Layer:** REST endpoints for registration (e.g. device join/leave), plus WebSocket gateway for pushing real-time alerts to app clients.  
  - **Scalability:** Deploy on auto-scaling instances or serverless (Kubernetes, AWS Lambda) so system scales with number of vehicles.  

### Risk Prediction Engine (Collisions)  
- **Logic:** Predict vehicle positions a few seconds ahead using current speed/heading. If two vehicles’ predicted paths intersect within a threshold distance (based on braking distance), raise an alert. This could be simple kinematics or a learned model.  
- **Edge Cases:** Lane-change detection, sudden stops, pedestrian hazards (if phone camera/vision were used). Initially focus on V2V collision alert (two cars on collision course).  
- **Output:** `risk_score` or `alert_type`. For example, if risk > 0.9, generate “Immediate collision” alert; if 0.5–0.9, “Potential collision, slow down”.  

### Communication Layer  
- **Protocols:**  
  - **MQTT (Pub/Sub):** For device-to-cloud telemetry because of its lightweight, reliable delivery (QoS), and native support in IoT frameworks【9†L443-L451】.  
  - **WebSockets/HTTP Push:** For server-to-app alerts. WebSockets provide low-latency bi-directional channels suitable for mobile/web apps【9†L469-L478】.  
  - **Bridging:** We can bridge MQTT and WebSocket by having a backend service subscribe to MQTT topics and forward messages to WebSocket clients (see [9†L533-L542] for a Node.js example).  
- **Message Patterns:** Use topic namespaces like `telemetry/vehicle/{id}` and `alerts/vehicle/{id}`. Broadcast alerts to multiple subscribers via topics (e.g. `alerts/region/123`).  
- **QoS:** Choose at-least-once for critical alerts; handle duplicates idempotently.  

### UI/UX Layer  
- **Design Goals:** Minimal driver distraction, clear visual/sound cues. Possibly voice alerts.  
- **Layout:** Map-centric view (using Google Maps or Mapbox). Icons for vehicles (self vs others). Warning banners appear on collision risk.  
- **Prototype Tools:** Google Stitch AI for UI prototyping【21†L309-L312】. Example Stitch prompt: *“show a driving-mode mobile UI with a map, car icons, and a red collision warning banner”*.  
- **User Workflow:** The app runs in driving mode, auto-starts when car moves. It alerts audibly/vibrantly only when needed (avoiding alarm fatigue).  

### Telemetry & Analytics  
- **Data Logging:** Store anonymized trip data (route, incidents) for later analysis. Use this to refine risk models.  
- **Monitoring:** Use cloud monitoring (e.g. AWS CloudWatch, Azure Monitor) to track message rates, server load, error rates.  
- **KPIs:** Mean latency, message throughput, alert accuracy, user engagement (active devices), and safety impact metrics (near-miss rate).  

### Security & Privacy  
- **Data Protection:** All communications use TLS. Vehicle IDs can be pseudonymous; only the cloud links IDs to user accounts privately. GPS and path data are sensitive, so by default we process on-device “raw data as much as possible” and only share abstractions or alerts【35†L71-L79】.  
- **GDPR Compliance:** This system collects location and driving behavior (personal data). We must get user consent and allow opting out. Follow EDPB guidelines: minimize data retention, anonymize data, allow users to delete history【35†L71-L79】【35†L155-L159】. Do Privacy Impact Assessments early.  
- **Authentication:** Each app/device uses a unique credential (like AWS IoT X.509 cert or JWT token). This ensures only registered vehicles can post telemetry. The AWS connected vehicle docs recommend X.509 and TLS for vehicle-cloud links【14†L13-L22】.  
- **Vehicle Integration Security:** Note the car’s **Telematics Control Unit (TCU)** is usually in an “unsecure domain” behind a gateway【26†L31-L39】. In our case, the smartphone connection is essentially another unsecure path. We must assume all external inputs (GPS, user) are untrusted and validate them.  

## Design Decisions and Rationale  
| **Area**            | **Options Considered**                                         | **Decision**                              | **Rationale**                                                                                                                                                                   |
|---------------------|----------------------------------------------------------------|-------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Connectivity**    | LTE/5G cellular, Wi-Fi Direct, DSRC (802.11p), Bluetooth       | **Cellular (Internet)**                   | Smartphones have LTE/5G always on; Wi-Fi/BT are short-range only【18†L87-L94】. No built-in DSRC on phones (requires new hardware). Cellular ensures city-wide coverage.         |
| **Messaging**       | HTTP REST polling, WebSockets, MQTT, gRPC                       | **MQTT + WebSockets**                     | MQTT excels at IoT telemetry/pub-sub【9†L443-L451】; WebSockets fit app push (browser-friendly, low-latency). Bridging allows each to handle its strength.                          |
| **Cloud Platform**  | AWS IoT/DynamoDB, Azure IoT Hub/CosmosDB, Google IoT Core/Firestore, Firebase | **AWS (or Azure) IoT + NoSQL DB** | AWS IoT Core and Azure IoT offer mature managed MQTT brokers and device auth【14†L13-L22】【16†L145-L150】. DynamoDB/MongoDB support high write loads. Cloud-native for scale.   |
| **Stream Proc**     | Serverless (AWS Lambda/Kinesis), Apache Kafka/Beam, Azure Stream  | **Kafka/Beam or Kinesis**             | Research uses Kafka/Beam for high-throughput ITS data【3†L71-L80】. Kinesis is equivalent. These handle millions of events with windowed analysis.                               |
| **UI Framework**    | Native iOS/Android, React Native, Web app (PWA)                | **Native/React Native**                   | In-car usage favors native or React Native for full device access (GPS, notifications). Google Stitch prototypes can generate React/Flutter code.                                 |
| **Database**        | SQL (PostgreSQL), NoSQL (MongoDB, DynamoDB), Time-series (InfluxDB) | **NoSQL (Mongo/Dynamo)**         | Telemetry is semi-structured and high-volume; NoSQL scales horizontally. MongoDB was used in ITS demo【3†L71-L80】; DynamoDB is AWS’s scalable managed option.                 |
| **Collision Algo.** | Rule-based kinematic, Machine Learning, Hybrid                 | **Start rule-based**                      | Simple physics (trajectory intersection) is transparent and easy to debug. ML could refine risk over time but adds complexity.                                                 |
| **Alerts Format**   | Text only, audio tones, AR overlay (HUD)                       | **Visual + audio**                        | Combine simple audible beep with on-screen text/warning icon. AR/HUD is future work.                                                                                           |
| **Environments**    | Dedicated on-prem servers, Public Cloud (AWS/Azure/GCP)        | **Public Cloud (AWS/Azure)**             | Public cloud offers scalability, global regions, and managed services for messaging/DB. AWS has a “Connected Mobility” lens with best practices【14†L13-L22】.                |

## Constraints & Assumptions  

- **No Custom Hardware:** The solution works **only** with existing consumer devices (phones/tablets) and their sensors. We assume users have phones with GPS and network.  
- **Network Connectivity:** Assumes cellular data (3G/4G/5G or Wi-Fi) is available. In dense urban areas or tunnels, connectivity may degrade, so some alerts could be delayed or missed.  
- **Mobile OS:** We assume background location tracking is permitted. (Android 10+ reminds users when apps use background location【33†L1353-L1361】; user must allow “Always on”.)  
- **Car Integration:** **Unknown** how to embed app in CarPlay/Android Auto without official APIs; we assume the app runs on the phone independently. OBD-II or CAN access is not implemented (no hardware interface). Integration with voice assistants is out-of-scope.  
- **Vehicle Data:** Only the data we send (GPS, speed, heading) is used. We assume this is enough for basic collision detection. We do **not** read engine/OBD data.  
- **Security:** We assume each device is registered (authenticated) and not malicious. Adversarial misuse (spoofed location) is a risk to mitigate later.  
- **Geofencing & Regions:** For scalable matching, we may divide the world into grid cells or use a geospatial index; precise implementation (e.g. Google S2) is not yet chosen (assumed as future detail).  

## Open Questions & Risks  

- **User Adoption:** Will drivers install and trust the app? Risk: low adoption means low network effects. *Mitigation:* Emphasize value, start with fleet trials, ensure minimal false alerts to build trust.  
- **False Positives/Negatives:** Overwarning annoys drivers; missing a collision is dangerous. *Mitigation:* Tune risk model conservatively; possibly allow user-adjusted sensitivity; use ML on logged data to improve accuracy.  
- **Privacy Concerns:** Drivers may object to sharing location. *Mitigation:* Anonymize data; share only abstract “here is an alert” to others. Follow GDPR best practices (get opt-in, allow data deletion)【35†L71-L79】.  
- **Latency/Scalability:** Internet-based alerts are slower than direct V2V (DSRC). *Mitigation:* Design for low server processing time (streaming), use multi-region cloud, and consider pre-emptive warnings if phones detect imminent collisions themselves.  
- **Battery/Resource Usage:** Continuous GPS and networking drains battery. *Mitigation:* Use adaptive sampling (e.g. slow down updates when speed <5mph), leverage OS APIs for efficient location updates, and ensure app is energy-optimized.  
- **Reliance on Single Point:** Cloud outage could disable the service. *Mitigation:* Deploy multi-region or multi-cloud failover, and fall back to on-device sensor-only alerts (if implemented).  

## Timeline & Milestones  

```mermaid
gantt
    title V2X Project Timeline
    dateFormat  YYYY-MM-DD
    section Research & Design
    Requirements & Spec        :done,   des1, 2026-05-01, 30d
    Tech Evaluation           :done,   des2, 2026-06-01, 30d
    section Core Development
    Module 1 (In-Car & Telemetry):active, dev1, 2026-07-01, 60d
    Module 2 (Mobile App & UI)    :dev2, 2026-08-01, 60d
    Module 3 (Cloud Backend)      :dev3, 2026-08-15, 75d
    Module 4 (Risk Engine)        :dev4, 2026-09-01, 60d
    section Integration & Testing
    Integration & End-to-End     :test1, 2026-11-01, 45d
    Field Testing (Pilot)        :test2, 2026-12-01, 45d
    Launch Prep & Marketing      :prep, 2026-12-15, 30d
    section Release
    Beta Release (Internal)     :milestone, 2027-01-01, 0d
    Public Release              :milestone, 2027-02-01, 0d
```

- **Owners & Effort:** (Example roles)  
  - *Lead Architect:* Project design and integration (30d)  
  - *Mobile Dev:* In-Car and Mobile App (120d)  
  - *Backend Dev:* Cloud services and risk logic (120d)  
  - *UI/UX Designer:* Prototyping with Stitch, user testing (60d)  
  - *QA/Test:* Automated tests and field trials (60d)  
  - *PM/Product:* Requirements, timelines, pilot coordination (ongoing)  

## Testing Plan, Metrics & Rollout  

- **Unit Tests:** Each module (telemetry ingestion, risk calc, alert display) will have automated tests.  
- **Integration Tests:** Simulate multiple virtual vehicles sending telemetry to verify end-to-end latency and correctness.  
- **Field Testing (Pilot):** Limited roll-out to a small fleet or volunteer drivers. Measure actual alert accuracy, latency (<500ms goal), and user feedback.  
- **Metrics/KPIs:**  
  - **System:** Throughput (msgs/sec), processing latency, uptime.  
  - **Safety:** Near-misses detected, reduction in reaction time.  
  - **UX:** Number of active users, retention, frequency of alerts per user.  
  - **Alerts:** True positive rate (alerts that correspond to real hazards), false positive rate.  

- **Rollout Strategy:**  
  1. **Alpha** internal team test with real cars.  
  2. **Beta** with controlled group of volunteers/partners.  
  3. **Public** release on App Stores with marketing to driving communities.  
  4. **Updates:** Iterate on user feedback, expand ML components once we have data.  

## Data Schemas & API Endpoints  

- **Telemetry Schema:**  
  - **vehicle_id** (string): unique ID of car/user.  
  - **timestamp** (ISO8601): time of reading.  
  - **location**: object `{lat: float, lon: float}`.  
  - **speed** (float, km/h) and **heading** (float, degrees).  
- **Example Telemetry Record (JSON):**  
  ```json
  {"vehicle_id":"veh123","timestamp":"2026-04-27T20:34:00Z",
   "location":{"lat":40.7128,"lon":-74.0060},"speed":60.5,"heading":182.3}
  ```  

- **Sample API:**  
  - `POST /api/telemetry` – sends telemetry. *Request:* JSON body as above. *Response:* 200 OK (ack or empty).  
  - `WS /api/alerts` – WebSocket endpoint where the client must send its `vehicle_id` upon connecting to subscribe to its alerts. *Server pushes:* JSON alerts like `{"type":"collision_warning","time":"2026-04-27T20:34:02Z","details":"Vehicle ahead braking"}`.  
  - `GET /api/devices` – lists active devices (for administration).  
  - `POST /api/register` – registers a new vehicle ID and returns credentials/cert. (Secured endpoint, admin use.)  

- **Example cURL Request:**  
  ```bash
  curl -X POST https://example.com/api/telemetry \
       -H "Content-Type: application/json" \
       -d '{"vehicle_id":"veh123","timestamp":"2026-04-27T20:34:00Z","location":{"lat":40.7128,"lon":-74.0060},"speed":60.5,"heading":182.3}'
  ```  
- **Example WebSocket Protocol:**  
  - Client sends on open: `{"action":"subscribe","vehicle_id":"veh123"}`.  
  - Server sends alert messages to that socket as JSON (see above).  

## Operational Considerations  

- **Scalability:** Use auto-scaling for servers. Message broker and DB must scale horizontally (Kafka + sharded DB or managed cloud services). Segment data by region if needed.  
- **Monitoring:** Track health via metrics/alerts (e.g. AWS CloudWatch or Prometheus). Monitor device connectivity, CPU load, error rates.  
- **Cost Estimates:** (AWS example) 10,000 cars connected 24×7 would incur ~$34.56/day for connectivity【41†L273-L282】. MQTT messaging is ~$1 per million messages【41†L299-L307】. Database storage and compute (Lambda/Kinesis) add additional cost. Using serverless and managed streaming will minimize ops overhead.  
- **Maintenance:** Plan for periodic ML model retraining as more driving data is collected. Also update app to keep compatibility with OS changes (e.g. Android/iOS location policies).  

## Integration Points (Unknowns)  

- **In-Vehicle Integration:** Currently **unspecified**: no direct link to car’s CAN bus or OBD. We assume the smartphone’s data suffices. Future: integrate with Android Automotive OS or after-market OBD dongles.  
- **Android Auto / Apple CarPlay:** Third-party apps have limited integration with these platforms. For now, use the phone/tablet standalone interface. We list these as *unknown* due to lack of public APIs for hazard alerts on CarPlay.  
- **Sensor Access:** We assume phone GPS and internal sensors only. Integration with vehicle’s native GPS (if available) is not planned.  
- **OS Permissions:** iOS requires “Always” location permission and cannot override Do Not Disturb. Android requires background location and ignores split between car/home mode if not on Android Auto. These platform details are complex and will be *assumed handled by user permission flows*.  

---

**Connected Sources:** This plan follows industry best practices for connected vehicles: use of managed cloud IoT services【14†L13-L22】, MQTT for telemetry【9†L443-L451】【16†L145-L150】, and stream processing architectures shown to handle vehicle data at scale【3†L71-L80】. We incorporate privacy guidelines for connected vehicles【35†L71-L79】【35†L155-L159】 and leverage AI-driven prototyping tools like Google Stitch for rapid UI design【21†L309-L312】. The timeline and structure ensure end-to-end delivery of a prototype within months.

