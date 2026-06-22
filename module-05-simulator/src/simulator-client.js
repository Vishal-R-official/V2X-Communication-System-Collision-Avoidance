'use strict';

/**
 * simulator-client.js
 *
 * MQTT client for simulator vehicles.
 * Self-signs JWT tokens using the shared JWT_SECRET (same as Module 01 broker).
 * Each simulated vehicle connects with: username=vehicle_id, password=<jwt>
 *
 * Also connects to Module 01's WebSocket bridge to listen for alerts
 * received back from the Risk Engine — used to verify scenario outcomes.
 */

require('dotenv').config();

const mqtt   = require('mqtt');
const jwt    = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const EventEmitter = require('events');
const logger = require('./logger');

const BROKER_URL  = `mqtt://${process.env.MQTT_BROKER_HOST || '127.0.0.1'}:${process.env.MQTT_BROKER_PORT || 1883}`;
const JWT_SECRET  = process.env.JWT_SECRET || 'v2x_super_secret_changeme_in_prod_32chars';
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || '1h';

/**
 * Issue a self-signed JWT for a simulator vehicle.
 * Uses the same secret and issuer as Module 01's vehicle registry.
 */
function issueToken(vehicleId) {
  return jwt.sign(
    { vehicle_id: vehicleId, jti: uuidv4(), sim: true },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES, issuer: 'v2x-telemetry-core', subject: vehicleId }
  );
}

// ─── SimulatorClient ─────────────────────────────────────────────────────────

class SimulatorClient extends EventEmitter {
  /**
   * @param {string} vehicleId
   */
  constructor(vehicleId) {
    super();
    this.vehicleId = vehicleId;
    this._client   = null;
    this._connected = false;
    this.stats = { published: 0, errors: 0 };
  }

  /** Connect this simulator vehicle to the broker. */
  connect() {
    return new Promise((resolve, reject) => {
      const token = issueToken(this.vehicleId);

      this._client = mqtt.connect(BROKER_URL, {
        clientId:        `sim-${this.vehicleId}-${uuidv4().slice(0, 6)}`,
        username:        this.vehicleId,
        password:        token,
        clean:           true,
        reconnectPeriod: 3000,
        connectTimeout:  8000,
        will: {
          topic:   `telemetry/vehicle/${this.vehicleId}/status`,
          payload: JSON.stringify({ vehicle_id: this.vehicleId, status: 'sim-offline' }),
          qos: 1, retain: true,
        },
      });

      this._client.once('connect', () => {
        this._connected = true;
        logger.info(`[sim-client:${this.vehicleId}] Connected ✓`);

        // Subscribe to alerts directed at this vehicle
        this._client.subscribe(`alerts/vehicle/${this.vehicleId}`, { qos: 1 });
        resolve();
      });

      this._client.on('message', (topic, msg) => {
        if (topic.startsWith('alerts/vehicle/')) {
          try {
            this.emit('alert', JSON.parse(msg.toString()));
          } catch (_) {}
        }
      });

      this._client.on('error', (err) => {
        logger.error(`[sim-client:${this.vehicleId}] ${err.message}`);
        this.emit('error', err);
        reject(err);
      });

      this._client.on('close', () => {
        this._connected = false;
      });
    });
  }

  /**
   * Publish a telemetry payload on behalf of this vehicle.
   * @param {object} payload  validated telemetry object
   */
  publish(payload) {
    return new Promise((resolve, reject) => {
      if (!this._connected) {
        this.stats.errors++;
        return reject(new Error(`[sim-client:${this.vehicleId}] Not connected`));
      }
      const topic = `telemetry/vehicle/${this.vehicleId}`;
      this._client.publish(topic, JSON.stringify(payload), { qos: 0 }, (err) => {
        if (err) { this.stats.errors++; return reject(err); }
        this.stats.published++;
        resolve();
      });
    });
  }

  disconnect() {
    return new Promise((resolve) => {
      if (!this._client) return resolve();
      this._client.end(false, {}, resolve);
    });
  }
}

module.exports = { SimulatorClient };
