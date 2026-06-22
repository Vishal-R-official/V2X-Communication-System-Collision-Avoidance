'use strict';

/**
 * V2X Module 01 — Telemetry Engine (telemetry.js)
 *
 * Responsibilities:
 *   1. buildPayload(vehicleState)  → constructs + validates telemetry JSON
 *   2. AdaptiveSampler             → controls publish frequency based on speed
 *   3. validateTelemetry(obj)      → reusable schema validation (used by broker too)
 */

require('dotenv').config();

const path   = require('path');
const Ajv    = require('ajv');
const addFormats = require('ajv-formats');
const schemas = require(path.join(__dirname, '../schemas/schemas.json'));

// ─── Schema Validation Setup ──────────────────────────────────────────────────

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const validateTelemetrySchema = ajv.compile(schemas.telemetry);
const validateAlertSchema     = ajv.compile(schemas.alert);

/**
 * Validate a telemetry payload object.
 * @param {object} data
 * @returns {{ valid: boolean, errors: Array|null }}
 */
function validateTelemetry(data) {
  const valid = validateTelemetrySchema(data);
  return {
    valid,
    errors: valid ? null : validateTelemetrySchema.errors,
  };
}

/**
 * Validate an alert payload object.
 * @param {object} data
 * @returns {{ valid: boolean, errors: Array|null }}
 */
function validateAlert(data) {
  const valid = validateAlertSchema(data);
  return {
    valid,
    errors: valid ? null : validateAlertSchema.errors,
  };
}

// ─── Payload Builder ──────────────────────────────────────────────────────────

/**
 * Build and validate a telemetry payload from a vehicle state object.
 *
 * @param {object} vehicleState
 * @param {string} vehicleState.vehicle_id
 * @param {number} vehicleState.lat         - Latitude in decimal degrees
 * @param {number} vehicleState.lon         - Longitude in decimal degrees
 * @param {number} vehicleState.speed       - Speed in km/h
 * @param {number} vehicleState.heading     - Heading in degrees [0, 360)
 * @param {number} [vehicleState.acceleration] - Longitudinal accel in m/s²
 * @param {number} [vehicleState.altitude]
 * @param {number} [vehicleState.gps_accuracy]
 *
 * @returns {{ payload: object, json: string, valid: boolean, errors: Array|null }}
 * @throws {Error} If required fields are missing (developer error)
 */
function buildPayload(vehicleState) {
  const {
    vehicle_id,
    lat,
    lon,
    speed,
    heading,
    acceleration,
    altitude,
    gps_accuracy,
  } = vehicleState;

  if (!vehicle_id || lat == null || lon == null || speed == null || heading == null) {
    throw new Error(
      `buildPayload: missing required fields in vehicleState: ${JSON.stringify(vehicleState)}`
    );
  }

  const payload = {
    vehicle_id,
    timestamp: new Date().toISOString(),
    location: {
      lat: parseFloat(lat.toFixed(7)),
      lon: parseFloat(lon.toFixed(7)),
    },
    speed: parseFloat(speed.toFixed(2)),
    heading: parseFloat(heading.toFixed(2)),
  };

  // Optional fields — only include if provided
  if (acceleration !== undefined && acceleration !== null) {
    payload.acceleration = parseFloat(acceleration.toFixed(3));
  }
  if (altitude !== undefined && altitude !== null) {
    payload.altitude = parseFloat(altitude.toFixed(1));
  }
  if (gps_accuracy !== undefined && gps_accuracy !== null) {
    payload.gps_accuracy = parseFloat(gps_accuracy.toFixed(2));
  }

  const { valid, errors } = validateTelemetry(payload);

  return {
    payload,
    json: JSON.stringify(payload),
    valid,
    errors,
  };
}

// ─── Adaptive Sampler ─────────────────────────────────────────────────────────

/**
 * AdaptiveSampler controls the telemetry publish frequency based on vehicle speed.
 *
 * Speed tiers (research spec):
 *   Speed < 5 km/h   → 0.2 Hz (publish every 5 000 ms)  — parked / near-stationary
 *   Speed 5–30 km/h  → 1.0 Hz (publish every 1 000 ms)  — city / slow
 *   Speed > 30 km/h  → 5.0 Hz (publish every   200 ms)  — highway / fast
 *
 * Rate transitions are smoothed — the sampler re-evaluates on every tick
 * and adjusts the interval dynamically without restarting the timer.
 *
 * Usage:
 *   const sampler = new AdaptiveSampler(async (state) => {
 *     const { payload, valid } = buildPayload(state);
 *     if (valid) await mqttClient.publish(topic, payload);
 *   });
 *   sampler.start(getVehicleState);  // getVehicleState() returns current state snapshot
 *   sampler.stop();
 */
class AdaptiveSampler {
  /**
   * @param {(state: object) => Promise<void>} onSample
   *   Called each tick with the current vehicleState.
   *   Async-safe: if the previous tick hasn't completed, it is skipped.
   */
  constructor(onSample) {
    if (typeof onSample !== 'function') {
      throw new TypeError('AdaptiveSampler: onSample must be a function');
    }

    this._onSample    = onSample;
    this._timer       = null;
    this._busy        = false;        // Prevent overlapping publishes
    this._currentHz   = null;
    this._getState    = null;

    // Stats
    this.stats = {
      published: 0,
      skipped:   0,
      errors:    0,
    };
  }

  /**
   * Determine publish interval (ms) from speed (km/h).
   * @param {number} speed
   * @returns {number} interval in milliseconds
   */
  static intervalForSpeed(speed) {
    if (speed < 5)  return 5000;   // 0.2 Hz
    if (speed <= 30) return 1000;  // 1.0 Hz
    return 200;                    // 5.0 Hz
  }

  /**
   * Determine Hz label from speed.
   * @param {number} speed
   * @returns {string}
   */
  static hzLabelForSpeed(speed) {
    if (speed < 5)  return '0.2 Hz';
    if (speed <= 30) return '1.0 Hz';
    return '5.0 Hz';
  }

  /**
   * Start adaptive sampling.
   * @param {() => object} getState  — called each tick to get current vehicle state
   */
  start(getState) {
    if (this._timer !== null) {
      throw new Error('AdaptiveSampler: already running — call stop() first');
    }
    if (typeof getState !== 'function') {
      throw new TypeError('AdaptiveSampler: getState must be a function');
    }

    this._getState = getState;
    this._scheduleNext();
  }

  /** Stop sampling. Safe to call multiple times. */
  stop() {
    if (this._timer !== null) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    this._getState = null;
  }

  /** Whether the sampler is currently running. */
  get running() {
    return this._timer !== null;
  }

  // ─── Private ───────────────────────────────────────────────────────────────

  _scheduleNext() {
    const state    = this._getState();
    const interval = AdaptiveSampler.intervalForSpeed(state?.speed ?? 0);
    const hz       = AdaptiveSampler.hzLabelForSpeed(state?.speed ?? 0);

    if (hz !== this._currentHz) {
      this._currentHz = hz;
      // Rate change logged externally via onSample metadata if needed
    }

    this._timer = setTimeout(async () => {
      await this._tick();
      if (this._getState !== null) {
        // Re-schedule only if still running
        this._scheduleNext();
      }
    }, interval);
  }

  async _tick() {
    if (this._busy) {
      this.stats.skipped++;
      return;
    }

    this._busy = true;
    try {
      const state = this._getState();
      await this._onSample(state);
      this.stats.published++;
    } catch (err) {
      this.stats.errors++;
      // Errors are swallowed here — caller's onSample should handle logging
    } finally {
      this._busy = false;
    }
  }
}

module.exports = { buildPayload, validateTelemetry, validateAlert, AdaptiveSampler };
