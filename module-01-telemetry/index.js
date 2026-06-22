'use strict';

/**
 * V2X Module 01 — Entry Point (index.js)
 *
 * Boot sequence:
 *   1. Load .env
 *   2. Start Aedes MQTT broker (Redis persistence, JWT auth)
 *   3. Subscribe broker PUBLISH events → update vehicle registry
 *   4. Start WebSocket bridge
 *   5. Register and start mock vehicles
 *   6. Print live stats every 10s
 *   7. Graceful shutdown on SIGINT / SIGTERM
 */

require('dotenv').config();

const { startBroker, stopBroker, broker } = require('./src/broker');
const { WsBridge }                        = require('./src/ws-bridge');
const { MockVehicle }                     = require('./src/mock-vehicle');
const { registry }                        = require('./src/vehicle-registry');
const logger                              = require('./src/logger');

// ─── Mock Vehicle Configuration ───────────────────────────────────────────────

// GPS offsets so vehicles start at distinct locations (~200m apart)
const MOCK_VEHICLE_CONFIG = [
  {
    vehicleId:     'VH001',
    scenario:      'highway',
    origin:        { lat: 28.6315, lon: 77.2167 },   // Connaught Place, New Delhi
    headingOffset: 0,
  },
  {
    vehicleId:     'VH002',
    scenario:      'city',
    origin:        { lat: 28.6322, lon: 77.2180 },   // ~150m NE
    headingOffset: 90,
  },
  {
    vehicleId:     'VH003',
    scenario:      'idle',
    origin:        { lat: 28.6308, lon: 77.2155 },   // ~150m SW
    headingOffset: 180,
  },
];

// ─── Broker → Registry Bridge ─────────────────────────────────────────────────

/**
 * Wire the live broker's PUBLISH events into the vehicle registry.
 * Every time a validated telemetry message arrives, the registry is updated.
 * (Schema validation happens inside broker.authorizePublish before this fires.)
 */
function wireBrokerToRegistry() {
  broker.on('publish', (packet, client) => {
    if (!client) return;  // Internal broker publish

    if (!packet.topic.startsWith('telemetry/vehicle/')) return;

    let payload;
    try {
      payload = JSON.parse(packet.payload.toString());
    } catch (_) {
      return; // Already rejected at auth stage; belt-and-suspenders
    }

    registry.updateVehicle(payload.vehicle_id, payload);
  });
}

// ─── Stats Reporter ───────────────────────────────────────────────────────────

function printStats(vehicles) {
  const regStats  = registry.getStats();
  const active    = registry.getActiveVehicles();

  const vehicleLines = active.map(v =>
    `  ${v.vehicle_id.padEnd(8)} | speed: ${String(v.speed?.toFixed(1) ?? '?').padStart(6)} km/h` +
    ` | heading: ${String(v.heading?.toFixed(1) ?? '?').padStart(6)}°` +
    ` | status: ${v.status}`
  ).join('\n');

  const publishTotals = vehicles.map(v => {
    const s = v.publishStats;
    return `  ${v.vehicleId.padEnd(8)} | pub: ${s.client.published ?? 0} | queued: ${s.client.queued ?? 0} | sampler-skip: ${s.sampler.skipped ?? 0}`;
  }).join('\n');

  logger.info(
    `\n╔══ V2X Telemetry Core — Live Stats ══════════════════════╗\n` +
    `║  Registry  total: ${regStats.total}  active: ${regStats.active}  registered: ${regStats.registered}\n` +
    `║  Active Vehicles:\n${vehicleLines || '  (none)'}\n` +
    `║  Publish Counters:\n${publishTotals}\n` +
    `╚═════════════════════════════════════════════════════════╝`
  );
}

// ─── Graceful Shutdown ────────────────────────────────────────────────────────

async function shutdown(vehicles, wsBridge, statsTimer) {
  logger.info('[index] Shutting down V2X Telemetry Core...');

  clearInterval(statsTimer);

  // Stop mock vehicles (they disconnect from broker)
  await Promise.all(vehicles.map(v => v.stop().catch(() => {})));

  // Stop WS bridge
  await wsBridge.stop().catch(() => {});

  // Stop registry expiry loop
  registry.stopExpiry();

  // Stop broker
  await stopBroker().catch(() => {});

  logger.info('[index] Shutdown complete. Bye.');
  process.exit(0);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  logger.info('╔══════════════════════════════════════════════╗');
  logger.info('║   V2X Communication System — Module 01      ║');
  logger.info('║   Telemetry Core & MQTT Engine               ║');
  logger.info('╚══════════════════════════════════════════════╝');

  // 1. Start MQTT broker
  logger.info('[index] Step 1/4 — Starting MQTT broker...');
  await startBroker();

  // 2. Wire broker publish events → registry
  logger.info('[index] Step 2/4 — Wiring broker → vehicle registry...');
  wireBrokerToRegistry();
  registry.startExpiry();

  // 3. Start WebSocket bridge
  logger.info('[index] Step 3/4 — Starting WebSocket bridge...');
  const wsBridge = new WsBridge();
  await wsBridge.start();

  // 4. Register + start mock vehicles
  logger.info('[index] Step 4/4 — Starting mock vehicles...');

  // Parse MOCK_VEHICLES env override if provided
  const envConfig = process.env.MOCK_VEHICLES;
  let vehicleConfigs = MOCK_VEHICLE_CONFIG;
  if (envConfig) {
    vehicleConfigs = envConfig.split(',').map((entry, i) => {
      const [id, scenario] = entry.trim().split(':');
      return {
        vehicleId:     id,
        scenario:      scenario || 'city',
        origin:        MOCK_VEHICLE_CONFIG[i]?.origin ?? MOCK_VEHICLE_CONFIG[0].origin,
        headingOffset: MOCK_VEHICLE_CONFIG[i]?.headingOffset ?? 0,
      };
    });
  }

  const vehicles = vehicleConfigs.map(cfg => new MockVehicle(cfg));

  // Start all vehicles (sequential to avoid broker connection race)
  for (const v of vehicles) {
    await v.start();
    await new Promise(r => setTimeout(r, 200)); // Brief stagger
  }

  logger.info(`[index] ${vehicles.length} mock vehicle(s) running.`);
  logger.info(`[index] MQTT broker    → mqtt://127.0.0.1:${process.env.MQTT_BROKER_PORT || 1883}`);
  logger.info(`[index] WebSocket gate → ws://127.0.0.1:${process.env.WS_BRIDGE_PORT || 8080}`);
  logger.info('[index] System ready ✓  (Ctrl+C to stop)');

  // Live stats every 10s
  const statsTimer = setInterval(() => printStats(vehicles), 10_000);

  // Graceful shutdown handlers
  const onShutdown = () => shutdown(vehicles, wsBridge, statsTimer);
  process.on('SIGINT',  onShutdown);
  process.on('SIGTERM', onShutdown);

  // Uncaught error safety net
  process.on('uncaughtException', (err) => {
    logger.error(`[index] Uncaught exception: ${err.message}\n${err.stack}`);
  });
  process.on('unhandledRejection', (reason) => {
    logger.error(`[index] Unhandled rejection: ${reason}`);
  });
}

main().catch((err) => {
  logger.error(`[index] Fatal startup error: ${err.message}\n${err.stack}`);
  process.exit(1);
});
