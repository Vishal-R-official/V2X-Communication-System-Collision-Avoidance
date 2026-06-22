'use strict';

/**
 * scenario-runner.js
 *
 * Executes a scenario definition against the live MQTT broker.
 *
 * A scenario provides:
 *   vehicles     — array of initial vehicle states
 *   duration     — simulated seconds to run
 *   tickHz       — simulation resolution (ticks per simulated second, default 5)
 *   advance(state, dt) — physics step function per vehicle
 *   expectedAlerts — { vehicleId, minSimTime, maxSimTime, type }[]
 *
 * The runner:
 *   1. Connects all vehicles to the broker
 *   2. On each tick: advance physics → build payload → publish
 *   3. Listens for alerts (from Risk Engine via broker subscriptions)
 *   4. At end of scenario: reports PASS/FAIL per expected alert
 *
 * Speed multiplier: SIM_SPEED=10 means the wall-clock tick interval is
 *   (1 / tickHz / SIM_SPEED) seconds — 10x faster than real-time.
 */

require('dotenv').config();

const path = require('path');
const { SimulatorClient } = require('./simulator-client');
const { projectPosition, wrapHeading } = require(
  path.join(__dirname, '../../shared/kinematics')
);
const logger = require('./logger');

const SIM_SPEED = parseFloat(process.env.SIM_SPEED || '1');

class ScenarioRunner {
  /**
   * @param {object} scenario  Scenario definition (see scenarios/*.js)
   */
  constructor(scenario) {
    this._scenario  = scenario;
    this._clients   = new Map();   // vehicleId → SimulatorClient
    this._states    = new Map();   // vehicleId → current physics state
    this._alerts    = [];          // received alerts during run
    this._simTime   = 0;           // simulated seconds elapsed
    this._timer     = null;
    this._running   = false;
  }

  /**
   * Connect all vehicles and run the scenario.
   * @returns {Promise<ScenarioResult>}
   */
  async run() {
    const scenario = this._scenario;

    logger.info(`\n${'═'.repeat(60)}`);
    logger.info(`[runner] Scenario: ${scenario.name}`);
    logger.info(`[runner] ${scenario.description}`);
    logger.info(`[runner] Duration: ${scenario.duration}s simulated | Speed: ${SIM_SPEED}×`);
    logger.info(`[runner] Vehicles: ${scenario.vehicles.map(v => v.vehicle_id).join(', ')}`);
    logger.info(`${'═'.repeat(60)}`);

    // 1. Connect all simulator vehicles
    for (const initialState of scenario.vehicles) {
      const isPrimary = ['VH_USER', 'VH_SIM_A', 'VH_NORTH', 'VH_HWY'].includes(initialState.vehicle_id);
      const mappedId = (isPrimary && process.env.USER_VEHICLE_ID) ? process.env.USER_VEHICLE_ID : initialState.vehicle_id;

      if (isPrimary && process.env.USER_VEHICLE_ID) {
        logger.info(`[runner] Mapping simulation primary vehicle ${initialState.vehicle_id} to user vehicle ID: ${mappedId}`);
      }

      const client = new SimulatorClient(mappedId);
      await client.connect();

      // Collect alerts as they arrive
      client.on('alert', (alert) => {
        const entry = { ...alert, _simTime: this._simTime, _receivedAt: Date.now() };
        this._alerts.push(entry);
        logger.info(
          `[runner] ⚠ ALERT received for ${mappedId} (original: ${initialState.vehicle_id}) at sim-T=${this._simTime.toFixed(1)}s` +
          ` | type: ${alert.type} | severity: ${alert.severity} | "${alert.details}"`
        );
      });

      this._clients.set(initialState.vehicle_id, client);
      this._states.set(initialState.vehicle_id, { ...initialState });
    }

    logger.info(`[runner] All ${this._clients.size} vehicles connected. Starting simulation...`);

    // 2. Run simulation loop
    const result = await this._simulationLoop();

    // 3. Evaluate expected alerts
    const evaluation = this._evaluateAlerts(scenario.expectedAlerts || []);

    // 4. Print result
    this._printResult(evaluation, result);

    // 5. Disconnect
    await this._disconnectAll();

    return { evaluation, stats: result };
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  _simulationLoop() {
    return new Promise((resolve) => {
      const scenario = this._scenario;
      const tickHz   = scenario.tickHz || 5;
      const totalTicks = Math.ceil(scenario.duration * tickHz);
      const dtSim    = 1 / tickHz;               // simulated seconds per tick
      const dtWall   = (dtSim / SIM_SPEED) * 1000; // wall-clock ms per tick

      let tick = 0;
      this._running = true;

      const stats = { ticks: 0, published: 0, errors: 0, startWall: Date.now() };

      const step = async () => {
        if (!this._running || tick >= totalTicks) {
          stats.elapsed = (Date.now() - stats.startWall) / 1000;
          return resolve(stats);
        }

        this._simTime = tick * dtSim;

        // Advance physics and publish for each vehicle
        const pubPromises = [];
        for (const [vehicleId, state] of this._states) {
          // Run scenario's advance function
          const newState = scenario.advance(vehicleId, state, dtSim, this._simTime);
          this._states.set(vehicleId, newState);

          const payload = this._buildPayload(newState);
          const client  = this._clients.get(vehicleId);

          pubPromises.push(
            client.publish(payload).then(() => {
              stats.published++;
            }).catch(() => {
              stats.errors++;
            })
          );
        }

        // Fire all publishes in parallel for this tick
        await Promise.all(pubPromises);
        stats.ticks++;

        // Log progress every 5 simulated seconds
        if (tick % Math.max(1, Math.floor(tickHz * 5)) === 0) {
          logger.info(`[runner] sim-T=${this._simTime.toFixed(1)}s | tick ${tick}/${totalTicks} | pub: ${stats.published}`);
          this._logVehicleStates();
        }

        tick++;
        this._timer = setTimeout(step, dtWall);
      };

      step();
    });
  }

  _buildPayload(state) {
    const isPrimary = ['VH_USER', 'VH_SIM_A', 'VH_NORTH', 'VH_HWY'].includes(state.vehicle_id);
    const mappedId = (isPrimary && process.env.USER_VEHICLE_ID) ? process.env.USER_VEHICLE_ID : state.vehicle_id;
    return {
      vehicle_id: mappedId,
      timestamp:  new Date().toISOString(),
      location:   { lat: parseFloat(state.lat.toFixed(7)), lon: parseFloat(state.lon.toFixed(7)) },
      speed:      parseFloat(state.speed.toFixed(2)),
      heading:    parseFloat(state.heading.toFixed(2)),
      acceleration: state.acceleration != null ? parseFloat(state.acceleration.toFixed(3)) : undefined,
      type:       state.type,
    };
  }

  _logVehicleStates() {
    for (const [id, state] of this._states) {
      logger.info(
        `  ${id.padEnd(12)} lat:${state.lat.toFixed(5)} lon:${state.lon.toFixed(5)}` +
        ` speed:${state.speed.toFixed(1)}km/h heading:${state.heading.toFixed(0)}°`
      );
    }
    // Log distance between vehicles if exactly 2
    if (this._states.size === 2) {
      const [s1, s2] = [...this._states.values()];
      const { distanceMeters } = require(path.join(__dirname, '../../shared/kinematics'));
      const dist = distanceMeters(s1.lat, s1.lon, s2.lat, s2.lon);
      logger.info(`  Distance between vehicles: ${dist.toFixed(1)} m`);
    }
  }

  _evaluateAlerts(expectedAlerts) {
    const results = expectedAlerts.map((expected) => {
      const isPrimary = ['VH_USER', 'VH_SIM_A', 'VH_NORTH', 'VH_HWY'].includes(expected.vehicleId);
      const mappedExpectedId = (isPrimary && process.env.USER_VEHICLE_ID) ? process.env.USER_VEHICLE_ID : expected.vehicleId;
      const received = this._alerts.find(
        (a) =>
          a.target_vehicle_id === mappedExpectedId &&
          (!expected.type || a.type === expected.type) &&
          a._simTime >= (expected.minSimTime || 0) &&
          a._simTime <= (expected.maxSimTime || Infinity)
      );
      return {
        expected,
        received: received || null,
        pass: !!received,
      };
    });
    return results;
  }

  _printResult(evaluation, stats) {
    const total  = evaluation.length;
    const passed = evaluation.filter(r => r.pass).length;
    const allPass = passed === total;

    logger.info(`\n${'─'.repeat(60)}`);
    logger.info(`[runner] SCENARIO RESULT: ${allPass ? '✅ PASS' : '❌ FAIL'}`);
    logger.info(`[runner] Expected alerts: ${total} | Received matching: ${passed}`);
    logger.info(`[runner] Total alerts received: ${this._alerts.length}`);
    logger.info(`[runner] Ticks: ${stats.ticks} | Published: ${stats.published} | Errors: ${stats.errors}`);
    logger.info(`[runner] Wall-clock elapsed: ${stats.elapsed?.toFixed(1)}s (${SIM_SPEED}× speed)`);

    for (const result of evaluation) {
      const status = result.pass ? '✅' : '❌';
      const isPrimary = ['VH_USER', 'VH_SIM_A', 'VH_NORTH', 'VH_HWY'].includes(result.expected.vehicleId);
      const displayId = (isPrimary && process.env.USER_VEHICLE_ID) ? `${result.expected.vehicleId} (mapped to ${process.env.USER_VEHICLE_ID})` : result.expected.vehicleId;
      logger.info(
        `  ${status} Vehicle: ${displayId}` +
        ` type:${result.expected.type || 'any'}` +
        ` window:[${result.expected.minSimTime || 0}s–${result.expected.maxSimTime || '∞'}s]` +
        (result.received ? ` → received at sim-T=${result.received._simTime.toFixed(1)}s` : ' → NOT received')
      );
    }

    if (this._alerts.length > 0 && evaluation.length === 0) {
      logger.info('[runner] (No expected alerts defined — alerts received above are informational)');
    }
    logger.info(`${'─'.repeat(60)}\n`);
  }

  async _disconnectAll() {
    for (const client of this._clients.values()) {
      await client.disconnect().catch(() => {});
    }
    this._running = false;
    if (this._timer) clearTimeout(this._timer);
  }
}

module.exports = { ScenarioRunner };
