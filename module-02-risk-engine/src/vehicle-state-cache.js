'use strict';

/**
 * vehicle-state-cache.js
 *
 * Maintains a sliding window of the most recent telemetry for every
 * vehicle the risk engine has ever seen. Also records a short history
 * (last N readings) for acceleration estimation and trend analysis.
 *
 * Key guarantees:
 *   - Thread-safe (Node.js is single-threaded, but operations are sync)
 *   - Stale entries (> STALE_DATA_S old) are excluded from proximity checks
 *   - Concurrent updates to the same vehicle_id are idempotent (last-write wins)
 */

require('dotenv').config();

const STALE_DATA_S  = parseFloat(process.env.STALE_DATA_S || '5');
const HISTORY_DEPTH = 5;   // Keep last 5 readings per vehicle for trend analysis

class VehicleStateCache {
  constructor() {
    /**
     * @type {Map<string, VehicleState>}
     * @typedef {object} VehicleState
     * @property {string} vehicle_id
     * @property {number} lat
     * @property {number} lon
     * @property {number} speed        - km/h
     * @property {number} heading      - degrees [0, 360)
     * @property {number} [acceleration] - m/s²
     * @property {number} receivedAt   - Date.now() when this telemetry arrived
     * @property {string} timestamp    - original ISO timestamp from vehicle
     * @property {VehicleState[]} history - last N states
     */
    this._cache   = new Map();
    this._history = new Map();  // vehicleId → VehicleState[]
  }

  /**
   * Upsert the latest telemetry for a vehicle.
   * @param {object} telemetry  Validated telemetry payload from MQTT
   */
  update(telemetry) {
    const id = telemetry.vehicle_id;

    const state = {
      vehicle_id:   id,
      lat:          telemetry.location.lat,
      lon:          telemetry.location.lon,
      speed:        telemetry.speed,
      heading:      telemetry.heading,
      acceleration: telemetry.acceleration ?? null,
      receivedAt:   Date.now(),
      timestamp:    telemetry.timestamp,
      type:         telemetry.type ?? 'car',
    };

    // Maintain rolling history
    if (!this._history.has(id)) this._history.set(id, []);
    const hist = this._history.get(id);
    hist.push({ ...state });
    if (hist.length > HISTORY_DEPTH) hist.shift();

    this._cache.set(id, state);
    return state;
  }

  /**
   * Get the current state for a vehicle, or null if not seen / stale.
   * @param {string} vehicleId
   * @param {boolean} [allowStale=false]  If false, returns null if data is stale
   * @returns {VehicleState|null}
   */
  get(vehicleId, allowStale = false) {
    const state = this._cache.get(vehicleId);
    if (!state) return null;
    if (!allowStale && this._isStale(state)) return null;
    return state;
  }

  /**
   * Get all fresh vehicle states (not stale).
   * @returns {VehicleState[]}
   */
  getFreshAll() {
    const now = Date.now();
    const cutoff = now - STALE_DATA_S * 1000;
    return [...this._cache.values()].filter(s => s.receivedAt > cutoff);
  }

  /**
   * Get the short history for a vehicle (up to HISTORY_DEPTH readings).
   * Returns newest-first.
   * @param {string} vehicleId
   * @returns {VehicleState[]}
   */
  getHistory(vehicleId) {
    return [...(this._history.get(vehicleId) || [])].reverse();
  }

  /**
   * Estimate the current acceleration for a vehicle from its history.
   * Uses the reported field if available, otherwise falls back to velocity
   * difference across the last two readings.
   * @param {string} vehicleId
   * @returns {number}  m/s²  (positive = speeding up, negative = braking)
   */
  estimateAcceleration(vehicleId) {
    const state = this._cache.get(vehicleId);
    if (!state) return 0;
    if (state.acceleration !== null) return state.acceleration;

    const hist = this._history.get(vehicleId) || [];
    if (hist.length < 2) return 0;

    const newest = hist[hist.length - 1];
    const prev   = hist[hist.length - 2];
    const dt = (newest.receivedAt - prev.receivedAt) / 1000;  // seconds

    if (dt < 0.01) return 0;

    const dv = (newest.speed - prev.speed) / 3.6;  // km/h → m/s delta
    return dv / dt;
  }

  /**
   * Total number of tracked vehicles.
   */
  get size() { return this._cache.size; }

  /**
   * All known vehicle IDs (including stale).
   */
  get vehicleIds() { return [...this._cache.keys()]; }

  /** @private */
  _isStale(state) {
    return Date.now() - state.receivedAt > STALE_DATA_S * 1000;
  }
}

module.exports = { VehicleStateCache };
