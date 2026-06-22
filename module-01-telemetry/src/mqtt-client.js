'use strict';

/**
 * V2X Module 01 — MQTT Client (mqtt-client.js)
 *
 * A production-grade MQTT publisher with:
 *   - Exponential backoff reconnection (1s → 2s → 4s... max 30s + ±500ms jitter)
 *   - Offline publish queue (flushed automatically on reconnect)
 *   - QoS 1 for all telemetry (at-least-once delivery)
 *   - EventEmitter interface: 'connected' | 'disconnected' | 'error' | 'published'
 *   - Clean topic helpers for V2X topic namespacing
 *
 * Internal connections (is_internal=true) bypass JWT auth on the broker side.
 */

require('dotenv').config();

const mqtt         = require('mqtt');
const EventEmitter = require('events');
const logger       = require('./logger');

const MQTT_PORT   = parseInt(process.env.MQTT_BROKER_PORT || '1883', 10);
const BROKER_HOST = process.env.MQTT_BROKER_HOST || '127.0.0.1';
const BROKER_URL  = `mqtt://${BROKER_HOST}:${MQTT_PORT}`;
const JWT_SECRET  = process.env.JWT_SECRET || 'v2x_super_secret_changeme_in_prod_32chars';

// Reconnect config
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS  = 30000;
const BACKOFF_JITTER  = 500;   // Random ±500ms to prevent thundering herd

// ─── Topic Helpers ────────────────────────────────────────────────────────────

const Topics = {
  telemetry: (vehicleId) => `telemetry/vehicle/${vehicleId}`,
  alert:     (vehicleId) => `alerts/vehicle/${vehicleId}`,
  alertAll:  ()          => 'alerts/#',
  telemetryAll: ()       => 'telemetry/#',
};

// ─── V2X MQTT Client ──────────────────────────────────────────────────────────

class V2XMqttClient extends EventEmitter {
  /**
   * @param {object} options
   * @param {string}  options.clientId      - MQTT client ID (usually vehicle_id)
   * @param {string}  options.token         - JWT token for authentication
   * @param {boolean} [options.isInternal]  - Skip auth for internal broker connections
   * @param {number}  [options.qos]         - Default QoS for publishes (default: 1)
   * @param {boolean} [options.cleanSession] - MQTT clean session flag (default: false for persistence)
   */
  constructor({ clientId, token, isInternal = false, qos = 1, cleanSession = false }) {
    super();

    this.clientId     = clientId;
    this._token       = token;
    this._isInternal  = isInternal;
    this._defaultQos  = qos;
    this._cleanSession = cleanSession;

    this._client      = null;
    this._connected   = false;
    this._retryCount  = 0;
    this._offlineQueue = [];   // Messages queued while disconnected

    // Stats
    this.stats = {
      published:  0,
      queued:     0,
      flushed:    0,
      reconnects: 0,
    };
  }

  /** Whether this client is currently connected to the broker. */
  get connected() {
    return this._connected;
  }

  /**
   * Connect to the MQTT broker.
   * Auto-reconnects with exponential backoff on disconnect.
   * @returns {Promise<void>} Resolves once the first connection is established.
   */
  connect() {
    return new Promise((resolve, reject) => {
      const options = {
        clientId:     this.clientId,
        username:     this.clientId,
        password:     this._token || '',
        clean:        this._cleanSession,
        reconnectPeriod: 0,    // We manage reconnect manually
        connectTimeout: 10000,
        keepalive:    60,
        protocolVersion: 4,    // MQTT 3.1.1
        will: {
          topic:   `telemetry/vehicle/${this.clientId}/status`,
          payload: JSON.stringify({ vehicle_id: this.clientId, status: 'offline' }),
          qos:     1,
          retain:  true,
        },
      };

      logger.info(`[mqtt-client:${this.clientId}] Connecting to ${BROKER_URL}`);
      this._client = mqtt.connect(BROKER_URL, options);

      // ── One-time resolve/reject for the initial connect ──────────────────
      let settled = false;
      const onFirstConnect = () => {
        if (!settled) { settled = true; resolve(); }
      };
      const onFirstError = (err) => {
        if (!settled) { settled = true; reject(err); }
      };

      // ── Event Handlers ────────────────────────────────────────────────────

      this._client.on('connect', () => {
        this._connected  = true;
        this._retryCount = 0;
        logger.info(`[mqtt-client:${this.clientId}] Connected ✓`);
        this.emit('connected', { clientId: this.clientId });
        this._flushOfflineQueue();
        onFirstConnect();
      });

      this._client.on('close', () => {
        if (!this._connected) return; // Already handling
        this._connected = false;
        logger.warn(`[mqtt-client:${this.clientId}] Disconnected`);
        this.emit('disconnected', { clientId: this.clientId });
        this._scheduleReconnect();
      });

      this._client.on('error', (err) => {
        logger.error(`[mqtt-client:${this.clientId}] Error: ${err.message}`);
        this.emit('error', err);
        onFirstError(err);
      });

      this._client.on('message', (topic, message) => {
        this.emit('message', topic, message);
      });
    });
  }

  /**
   * Publish a message to the broker.
   * If disconnected, the message is queued and flushed on reconnect.
   *
   * @param {string}  topic
   * @param {string|Buffer|object} payload  - Objects are JSON.stringify'd automatically
   * @param {object}  [options]
   * @param {number}  [options.qos]         - Override default QoS
   * @param {boolean} [options.retain]
   * @returns {Promise<void>}
   */
  publish(topic, payload, options = {}) {
    return new Promise((resolve, reject) => {
      const serialized = typeof payload === 'object' && !Buffer.isBuffer(payload)
        ? JSON.stringify(payload)
        : payload;

      const qos    = options.qos    ?? this._defaultQos;
      const retain = options.retain ?? false;

      if (!this._connected) {
        // Queue message for later delivery
        this._offlineQueue.push({ topic, payload: serialized, qos, retain, resolve, reject });
        this.stats.queued++;
        logger.debug(`[mqtt-client:${this.clientId}] Queued (offline): ${topic}`);
        return;
      }

      this._client.publish(topic, serialized, { qos, retain }, (err) => {
        if (err) {
          logger.error(`[mqtt-client:${this.clientId}] Publish failed: ${err.message}`);
          this.emit('error', err);
          return reject(err);
        }
        this.stats.published++;
        this.emit('published', { topic, size: serialized.length });
        resolve();
      });
    });
  }

  /**
   * Subscribe to a topic.
   * @param {string|string[]} topics
   * @param {number} [qos=1]
   * @returns {Promise<void>}
   */
  subscribe(topics, qos = 1) {
    return new Promise((resolve, reject) => {
      if (!this._connected) {
        return reject(new Error('Not connected — cannot subscribe'));
      }
      this._client.subscribe(topics, { qos }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
  }

  /**
   * Gracefully disconnect from the broker.
   * @returns {Promise<void>}
   */
  disconnect() {
    return new Promise((resolve) => {
      if (!this._client) return resolve();
      this._client.end(false, {}, () => {
        this._connected = false;
        logger.info(`[mqtt-client:${this.clientId}] Disconnected gracefully`);
        resolve();
      });
    });
  }

  // ─── Private ─────────────────────────────────────────────────────────────────

  /**
   * Flush the offline publish queue on reconnect.
   */
  async _flushOfflineQueue() {
    if (this._offlineQueue.length === 0) return;

    logger.info(`[mqtt-client:${this.clientId}] Flushing ${this._offlineQueue.length} queued messages`);
    const queue = this._offlineQueue.splice(0); // drain atomically

    for (const { topic, payload, qos, retain, resolve, reject } of queue) {
      await this.publish(topic, payload, { qos, retain }).then(resolve).catch(reject);
      this.stats.flushed++;
    }
  }

  /**
   * Schedule a reconnect attempt with exponential backoff + jitter.
   */
  _scheduleReconnect() {
    this._retryCount++;
    const base    = Math.min(BACKOFF_BASE_MS * Math.pow(2, this._retryCount - 1), BACKOFF_MAX_MS);
    const jitter  = (Math.random() * 2 - 1) * BACKOFF_JITTER; // ±BACKOFF_JITTER ms
    const delay   = Math.max(0, Math.round(base + jitter));

    logger.info(
      `[mqtt-client:${this.clientId}] Reconnect attempt ${this._retryCount} in ${delay}ms ` +
      `(backoff base: ${base}ms)`
    );

    setTimeout(async () => {
      try {
        this._client.reconnect();
        this.stats.reconnects++;
      } catch (err) {
        logger.error(`[mqtt-client:${this.clientId}] Reconnect failed: ${err.message}`);
        this._scheduleReconnect(); // Keep trying
      }
    }, delay);
  }
}

module.exports = { V2XMqttClient, Topics };
