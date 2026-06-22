'use strict';

/**
 * V2X Module 01 — Mock Vehicle Simulator (mock-vehicle.js)
 *
 * Simulates a moving vehicle for development and testing.
 *
 * Scenarios:
 *   'highway' — Straight road, 90–120 km/h, slight heading drift
 *   'city'    — Stop-and-go, 0–60 km/h, frequent turns
 *   'idle'    — Parked, speed = 0, stationary
 *
 * GPS origin (default): Connaught Place, New Delhi, India
 *   lat: 28.6315, lon: 77.2167
 * A realistic urban location for a South Asian V2X demo.
 *
 * Usage:
 *   const v = new MockVehicle({ vehicleId: 'VH001', scenario: 'highway' });
 *   v.start(async (state) => {
 *     const { payload, valid } = buildPayload(state);
 *     if (valid) await client.publish(Topics.telemetry(state.vehicle_id), payload);
 *   });
 *   v.stop();
 */

require('dotenv').config();

const { AdaptiveSampler, buildPayload } = require('./telemetry');
const { V2XMqttClient, Topics }         = require('./mqtt-client');
const { registry }                      = require('./vehicle-registry');
const logger = require('./logger');

// ─── Constants ────────────────────────────────────────────────────────────────

const EARTH_RADIUS_KM = 6371;
const KMH_TO_MS       = 1 / 3.6;     // km/h → m/s
const MS_TO_DEG_LAT   = 1 / 111000;  // 1 degree lat ≈ 111 km

// GPS origin: Connaught Place, New Delhi
const DEFAULT_ORIGIN = { lat: 28.6315, lon: 77.2167 };

// ─── Kinematic Helpers ────────────────────────────────────────────────────────

/**
 * Convert heading (degrees) to a unit vector [dx, dy] in lon/lat space.
 * Heading 0° = North, 90° = East, etc.
 * @param {number} heading - degrees
 * @returns {{ dlat: number, dlon: number }} per-meter increments
 */
function headingToVector(heading) {
  const rad = (heading * Math.PI) / 180;
  return {
    dlat:  Math.cos(rad) * MS_TO_DEG_LAT,
    dlon:  Math.sin(rad) * MS_TO_DEG_LAT / Math.cos((DEFAULT_ORIGIN.lat * Math.PI) / 180),
  };
}

/**
 * Clamp a value between min and max.
 */
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Wrap a heading value to [0, 360).
 */
function wrapHeading(h) {
  return ((h % 360) + 360) % 360;
}

/**
 * Small random perturbation within ±range.
 */
function jitter(range) {
  return (Math.random() * 2 - 1) * range;
}

// ─── Scenario Definitions ─────────────────────────────────────────────────────

const SCENARIOS = {
  /**
   * Highway: straight fast road.
   * Speed 90–120 km/h, slight heading drift (mimics gentle curves).
   * Heading starts at 45° (North-East).
   */
  highway: {
    initialSpeed:   100,       // km/h
    initialHeading:  45,       // degrees
    speedMin:        80,
    speedMax:       130,
    headingDriftMax:  2,       // degrees per tick
    accelerationSigma: 0.5,   // m/s² stddev
    /**
     * Update step: small heading drift, constant high speed with slight variation.
     * @param {object} state - current vehicle state
     * @param {number} dt    - elapsed seconds since last tick
     * @returns {object}     - updated state
     */
    step(state, dt) {
      const newHeading = wrapHeading(state.heading + jitter(this.headingDriftMax));
      const speedChange = jitter(1.5);
      const newSpeed   = clamp(state.speed + speedChange, this.speedMin, this.speedMax);
      const accel      = (newSpeed - state.speed) * KMH_TO_MS / Math.max(dt, 0.001);

      const vec = headingToVector(newHeading);
      const distM  = newSpeed * KMH_TO_MS * dt;         // metres traveled

      return {
        ...state,
        lat:          state.lat + vec.dlat * distM,
        lon:          state.lon + vec.dlon * distM,
        speed:        newSpeed,
        heading:      newHeading,
        acceleration: parseFloat(clamp(accel, -5, 5).toFixed(3)),
      };
    },
  },

  /**
   * City: urban stop-and-go with frequent turns.
   * Speed 0–60 km/h, random acceleration/deceleration, periodic 90° turns.
   */
  city: {
    initialSpeed:     20,
    initialHeading:    0,      // North
    speedMin:          0,
    speedMax:         60,
    headingDriftMax:   3,
    _turnCooldown:     0,      // Ticks until next turn is allowed

    step(state, dt) {
      // Decide to accelerate, decelerate, or cruise
      const targetSpeed = (() => {
        const roll = Math.random();
        if (roll < 0.15) return 0;             // Red light — stop
        if (roll < 0.35) return jitter(15) + 30; // Slow city speed
        return jitter(10) + 50;                // Moving freely
      })();

      const speedDelta  = clamp((targetSpeed - state.speed) * 0.3, -8, 5);  // Realistic accel
      const newSpeed    = clamp(state.speed + speedDelta, this.speedMin, this.speedMax);
      const accel       = speedDelta * KMH_TO_MS / Math.max(dt, 0.001);

      // Periodic 90° turn
      this._turnCooldown = (this._turnCooldown || 0) - 1;
      let newHeading = state.heading + jitter(this.headingDriftMax);
      if (this._turnCooldown <= 0 && newSpeed > 10 && Math.random() < 0.05) {
        const turn = [0, 90, -90, 180][Math.floor(Math.random() * 4)];
        newHeading += turn;
        this._turnCooldown = 20; // No turn for next 20 ticks
      }
      newHeading = wrapHeading(newHeading);

      const vec    = headingToVector(newHeading);
      const distM  = newSpeed * KMH_TO_MS * dt;

      return {
        ...state,
        lat:          state.lat + vec.dlat * distM,
        lon:          state.lon + vec.dlon * distM,
        speed:        newSpeed,
        heading:      newHeading,
        acceleration: parseFloat(clamp(accel, -8, 5).toFixed(3)),
      };
    },
  },

  /**
   * Idle: parked vehicle. Extremely low update rate (via adaptive sampler).
   * Slight GPS jitter simulates sensor noise at rest.
   */
  idle: {
    initialSpeed:    0,
    initialHeading:  0,

    step(state, dt) {
      return {
        ...state,
        lat:          state.lat + jitter(0.000001),  // ~0.1m GPS noise
        lon:          state.lon + jitter(0.000001),
        speed:        0,
        heading:      state.heading,
        acceleration: 0,
      };
    },
  },
};

// ─── MockVehicle Class ────────────────────────────────────────────────────────

class MockVehicle {
  /**
   * @param {object} options
   * @param {string}  options.vehicleId           - Unique vehicle ID
   * @param {'highway'|'city'|'idle'} options.scenario
   * @param {{ lat: number, lon: number }} [options.origin] - Starting GPS coords
   * @param {number}  [options.headingOffset]     - Add to initial heading (degrees)
   */
  constructor({ vehicleId, scenario = 'city', origin = DEFAULT_ORIGIN, headingOffset = 0 }) {
    if (!SCENARIOS[scenario]) {
      throw new Error(`MockVehicle: unknown scenario '${scenario}'. Use: ${Object.keys(SCENARIOS).join(', ')}`);
    }

    this.vehicleId  = vehicleId;
    this._scenario  = { ...SCENARIOS[scenario] };   // Clone so each instance has own state
    this._sampler   = null;
    this._client    = null;
    this._lastTickMs = null;

    // Initial vehicle state
    this._state = {
      vehicle_id: vehicleId,
      lat:        origin.lat,
      lon:        origin.lon,
      speed:      this._scenario.initialSpeed,
      heading:    wrapHeading((this._scenario.initialHeading || 0) + headingOffset),
      acceleration: 0,
      gps_accuracy: 3.5,  // metres
    };

    logger.info(`[mock-vehicle:${vehicleId}] Created — scenario: ${scenario} | origin: ${origin.lat},${origin.lon}`);
  }

  /** Current state snapshot (immutable copy). */
  get state() {
    return { ...this._state };
  }

  /**
   * Register this vehicle in the registry, connect to MQTT broker,
   * and start adaptive-rate telemetry publishing.
   *
   * @returns {Promise<void>} Resolves when connected and publishing.
   */
  async start() {
    // 1. Register in vehicle registry and get JWT
    const { token } = registry.registerVehicle(this.vehicleId);

    // 2. Create MQTT client
    this._client = new V2XMqttClient({
      clientId: this.vehicleId,
      token,
      qos:      1,
      cleanSession: false,  // Persist subscriptions across reconnects
    });

    await this._client.connect();

    // 3. Wire adaptive sampler → MQTT publish
    this._sampler = new AdaptiveSampler(async (vehicleState) => {
      const { payload, json, valid, errors } = buildPayload(vehicleState);
      if (!valid) {
        logger.warn(`[mock-vehicle:${this.vehicleId}] Payload validation failed: ${JSON.stringify(errors)}`);
        return;
      }

      const topic = Topics.telemetry(this.vehicleId);
      await this._client.publish(topic, json, { qos: 1 });

      // Update registry with latest state
      registry.updateVehicle(this.vehicleId, payload);

      logger.debug(
        `[mock-vehicle:${this.vehicleId}] Published → speed: ${payload.speed} km/h | ` +
        `heading: ${payload.heading}° | lat: ${payload.location.lat} lon: ${payload.location.lon}`
      );
    });

    // Start sampler — calls getState() each tick to get the current (advancing) position
    this._lastTickMs = Date.now();
    this._sampler.start(() => {
      // Advance the world state on each tick
      const now = Date.now();
      const dt  = (now - this._lastTickMs) / 1000;  // seconds
      this._lastTickMs = now;

      this._state = this._scenario.step(this._state, dt);
      return { ...this._state };
    });

    logger.info(`[mock-vehicle:${this.vehicleId}] Publishing telemetry ▶`);
  }

  /**
   * Stop telemetry and disconnect from broker.
   * @returns {Promise<void>}
   */
  async stop() {
    this._sampler?.stop();
    await this._client?.disconnect();
    logger.info(`[mock-vehicle:${this.vehicleId}] Stopped ■`);
  }

  /** True if the sampler is active. */
  get running() {
    return this._sampler?.running ?? false;
  }

  /** Publisher stats passthrough. */
  get publishStats() {
    return {
      sampler: this._sampler?.stats ?? {},
      client:  this._client?.stats ?? {},
    };
  }
}

module.exports = { MockVehicle, SCENARIOS, DEFAULT_ORIGIN };
