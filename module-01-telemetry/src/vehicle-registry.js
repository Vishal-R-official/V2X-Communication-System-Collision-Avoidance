'use strict';

/**
 * V2X Module 01 — Vehicle Registry (vehicle-registry.js)
 *
 * In-memory store of all active V2X vehicle nodes.
 *
 * Responsibilities:
 *   - registerVehicle(id)          → issue signed JWT + store entry
 *   - updateVehicle(id, telemetry) → update last-seen + current state
 *   - getVehicle(id)               → get a single vehicle's state
 *   - getActiveVehicles()          → vehicles seen in last ACTIVE_WINDOW_MS
 *   - getAllVehicles()              → all registered vehicles (including inactive)
 *   - deregisterVehicle(id)        → remove from registry
 *   - expireStaleVehicles()        → auto-runs every EXPIRY_CHECK_MS
 *   - verifyToken(token)           → validate a vehicle JWT
 *
 * Stale vehicle rule: a vehicle not seen for > STALE_THRESHOLD_MS is removed.
 * Active vehicle rule: seen in last ACTIVE_WINDOW_MS (default 10s).
 */

require('dotenv').config();

const jwt    = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const EventEmitter = require('events');
const logger = require('./logger');

const JWT_SECRET     = process.env.JWT_SECRET || 'v2x_super_secret_changeme_in_prod_32chars';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30d';

const ACTIVE_WINDOW_MS  = 10_000;   // 10s — considered "active"
const STALE_THRESHOLD_MS = 30_000;  // 30s — remove if not seen
const EXPIRY_CHECK_MS    = 5_000;   // Check every 5s

class VehicleRegistry extends EventEmitter {
  constructor() {
    super();

    /**
     * @type {Map<string, VehicleEntry>}
     * @typedef {object} VehicleEntry
     * @property {string}  vehicle_id
     * @property {string}  token         - JWT
     * @property {string}  registered_at - ISO timestamp
     * @property {string|null} last_seen - ISO timestamp of last telemetry
     * @property {object|null} location  - { lat, lon }
     * @property {number|null} speed     - km/h
     * @property {number|null} heading   - degrees
     * @property {number|null} acceleration
     * @property {'active'|'idle'|'stale'|'offline'} status
     * @property {number}  message_count - total messages received
     */
    this._vehicles     = new Map();
    this._expiryTimer  = null;

    this.stats = {
      registered: 0,
      expired:    0,
    };
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  /** Start the stale-vehicle expiry loop. */
  startExpiry() {
    if (this._expiryTimer) return;
    this._expiryTimer = setInterval(() => this.expireStaleVehicles(), EXPIRY_CHECK_MS);
    logger.debug('[registry] Stale-vehicle expiry loop started');
  }

  /** Stop the expiry loop (call on shutdown). */
  stopExpiry() {
    if (this._expiryTimer) {
      clearInterval(this._expiryTimer);
      this._expiryTimer = null;
    }
  }

  // ─── CRUD ───────────────────────────────────────────────────────────────────

  /**
   * Register a new vehicle and issue a JWT token.
   * If the vehicle is already registered, returns the existing token.
   *
   * @param {string} vehicleId
   * @param {object} [metadata] - optional { make, model, year }
   * @returns {{ token: string, alreadyExisted: boolean }}
   */
  registerVehicle(vehicleId, metadata = {}) {
    if (!vehicleId || typeof vehicleId !== 'string') {
      throw new TypeError('registerVehicle: vehicleId must be a non-empty string');
    }

    if (this._vehicles.has(vehicleId)) {
      const existing = this._vehicles.get(vehicleId);
      logger.debug(`[registry] Vehicle already registered: ${vehicleId}`);
      return { token: existing.token, alreadyExisted: true };
    }

    const token = jwt.sign(
      {
        vehicle_id: vehicleId,
        jti:        uuidv4(),       // unique token ID — allows revocation later
        ...metadata,
      },
      JWT_SECRET,
      {
        expiresIn: JWT_EXPIRES_IN,
        issuer:    'v2x-telemetry-core',
        subject:   vehicleId,
      }
    );

    const now = new Date().toISOString();
    this._vehicles.set(vehicleId, {
      vehicle_id:     vehicleId,
      token,
      registered_at:  now,
      last_seen:      null,
      location:       null,
      speed:          null,
      heading:        null,
      acceleration:   null,
      status:         'offline',
      message_count:  0,
      metadata,
    });

    this.stats.registered++;
    logger.info(`[registry] Registered vehicle: ${vehicleId}`);
    this.emit('vehicle:registered', { vehicle_id: vehicleId });

    return { token, alreadyExisted: false };
  }

  /**
   * Update a vehicle's telemetry state.
   * Creates the entry if missing (auto-register for broker-side updates).
   *
   * @param {string} vehicleId
   * @param {object} telemetry - validated telemetry payload
   */
  updateVehicle(vehicleId, telemetry) {
    if (!this._vehicles.has(vehicleId)) {
      // Auto-register if the vehicle hasn't been formally registered
      this.registerVehicle(vehicleId);
    }

    const entry = this._vehicles.get(vehicleId);
    const now   = Date.now();

    entry.last_seen     = new Date().toISOString();
    entry.location      = telemetry.location;
    entry.speed         = telemetry.speed;
    entry.heading       = telemetry.heading;
    entry.acceleration  = telemetry.acceleration ?? null;
    entry.message_count += 1;

    // Determine status from speed
    if (telemetry.speed < 5) {
      entry.status = 'idle';
    } else {
      entry.status = 'active';
    }

    this.emit('vehicle:updated', { vehicle_id: vehicleId, state: this._sanitize(entry) });
  }

  /**
   * Get a single vehicle's current state.
   * @param {string} vehicleId
   * @returns {VehicleEntry|null}
   */
  getVehicle(vehicleId) {
    const entry = this._vehicles.get(vehicleId);
    return entry ? this._sanitize(entry) : null;
  }

  /**
   * Get all vehicles seen within ACTIVE_WINDOW_MS.
   * @returns {VehicleEntry[]}
   */
  getActiveVehicles() {
    const cutoff = Date.now() - ACTIVE_WINDOW_MS;
    const active = [];
    for (const entry of this._vehicles.values()) {
      if (entry.last_seen && new Date(entry.last_seen).getTime() > cutoff) {
        active.push(this._sanitize(entry));
      }
    }
    return active;
  }

  /**
   * Get all registered vehicles (including offline).
   * @returns {VehicleEntry[]}
   */
  getAllVehicles() {
    return [...this._vehicles.values()].map(e => this._sanitize(e));
  }

  /**
   * Remove a vehicle from the registry.
   * @param {string} vehicleId
   * @returns {boolean} true if removed
   */
  deregisterVehicle(vehicleId) {
    const existed = this._vehicles.delete(vehicleId);
    if (existed) {
      logger.info(`[registry] Deregistered vehicle: ${vehicleId}`);
      this.emit('vehicle:deregistered', { vehicle_id: vehicleId });
    }
    return existed;
  }

  /**
   * Remove vehicles not seen for > STALE_THRESHOLD_MS.
   * Called automatically every EXPIRY_CHECK_MS.
   */
  expireStaleVehicles() {
    const cutoff = Date.now() - STALE_THRESHOLD_MS;
    for (const [vehicleId, entry] of this._vehicles) {
      if (!entry.last_seen) continue; // Never connected, keep entry
      if (new Date(entry.last_seen).getTime() < cutoff) {
        entry.status = 'stale';
        // We mark stale but don't remove immediately — allows graceful re-connect
        logger.debug(`[registry] Vehicle stale: ${vehicleId} (last seen: ${entry.last_seen})`);
        this.emit('vehicle:stale', { vehicle_id: vehicleId });
      }
    }
  }

  // ─── Auth ───────────────────────────────────────────────────────────────────

  /**
   * Verify a JWT token.
   * @param {string} token
   * @returns {{ valid: boolean, decoded: object|null, error: string|null }}
   */
  verifyToken(token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET, {
        issuer: 'v2x-telemetry-core',
      });
      return { valid: true, decoded, error: null };
    } catch (err) {
      return { valid: false, decoded: null, error: err.message };
    }
  }

  // ─── Stats ──────────────────────────────────────────────────────────────────

  getStats() {
    return {
      ...this.stats,
      total:  this._vehicles.size,
      active: this.getActiveVehicles().length,
    };
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  /** Return entry without internal fields (token). */
  _sanitize(entry) {
    const { token, ...rest } = entry;
    return rest;
  }
}

// Export a singleton — all modules share one registry
const registry = new VehicleRegistry();
module.exports = { VehicleRegistry, registry };
