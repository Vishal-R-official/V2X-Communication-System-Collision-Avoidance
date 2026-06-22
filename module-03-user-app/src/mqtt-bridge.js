'use strict';

/**
 * mqtt-bridge.js
 *
 * Connects to Module 01's MQTT broker as an internal subscriber.
 * Subscribes to telemetry/# and alerts/# and maintains a live
 * vehicle state cache. Emits EventEmitter events so the WsGateway
 * can broadcast updates to every connected browser client.
 */

const EventEmitter = require('events');
const mqtt         = require('mqtt');
const { v4: uuidv4 } = require('uuid');
const logger       = require('./logger');

const BROKER_URL       = `mqtt://${process.env.MQTT_BROKER_HOST || '127.0.0.1'}:${process.env.MQTT_BROKER_PORT || 1883}`;
const STALE_VEHICLE_MS = parseInt(process.env.STALE_VEHICLE_MS || '10000', 10);
const MAX_ALERTS       = 200;

class MqttBridge extends EventEmitter {
  constructor() {
    super();
    this._client     = null;
    this._resolved   = false;   // guard: initial connect() promise fires once
    this._vehicles   = new Map();   // vehicleId → enriched telemetry state
    this._alerts     = [];          // ring buffer of recent alerts
    this._stats      = {
      connected:          false,
      telemetryReceived:  0,
      alertsReceived:     0,
      connectedAt:        null,
      brokerUrl:          BROKER_URL,
    };
  }

  // ─── Public API ─────────────────────────────────────────────────────────────

  /** Connect to MQTT broker and begin listening. */
  async connect() {
    return new Promise((resolve, reject) => {
      const clientId = `user-app-bridge-${uuidv4().slice(0, 8)}`;
      this._resolved = false;

      this._client = mqtt.connect(BROKER_URL, {
        clientId,
        username:        'user-app',
        password:        '__INTERNAL__',
        clean:           true,
        reconnectPeriod: 3000,
        connectTimeout:  10000,
      });

      // Use .on (not .once) so we resubscribe after broker restarts
      this._client.on('connect', () => {
        this._stats.connected   = true;
        this._stats.connectedAt = new Date().toISOString();
        logger.info(`[mqtt-bridge] Connected to broker as ${clientId}`);

        this._client.subscribe(['telemetry/#', 'alerts/#'], { qos: 1 }, (err) => {
          if (err) {
            logger.error(`[mqtt-bridge] Subscribe failed: ${err.message}`);
            if (!this._resolved) { this._resolved = true; reject(err); }
            return;
          }
          logger.info('[mqtt-bridge] Subscribed → telemetry/# | alerts/#');
          if (!this._resolved) { this._resolved = true; resolve(); }
        });
      });

      this._client.on('message', (topic, buf) => this._onMessage(topic, buf));

      this._client.on('error', (err) => {
        logger.error(`[mqtt-bridge] MQTT error: ${err.message}`);
        this._stats.connected = false;
        // Only reject the initial promise — subsequent errors just log
        if (!this._resolved) { this._resolved = true; reject(err); }
      });

      this._client.on('reconnect', () => {
        logger.info('[mqtt-bridge] Reconnecting to broker…');
      });

      this._client.on('close', () => {
        this._stats.connected = false;
        logger.warn('[mqtt-bridge] Broker connection closed');
        this.emit('broker_offline');
      });
    });
  }

  /** Publish a telemetry payload to the broker on behalf of a browser vehicle. */
  publish(vehicleId, payload) {
    if (!this._client || !this._client.connected) return;
    const topic = `telemetry/vehicle/${vehicleId}`;
    this._client.publish(topic, JSON.stringify(payload), { qos: 1 });
  }

  async disconnect() {
    if (!this._client) return;
    await new Promise(resolve => this._client.end(false, {}, resolve));
    logger.info('[mqtt-bridge] Disconnected.');
  }

  /** Returns all vehicles that have sent telemetry within STALE_VEHICLE_MS. */
  getVehicles() {
    const now = Date.now();
    const result = {};
    for (const [id, state] of this._vehicles) {
      if (now - state._lastSeen < STALE_VEHICLE_MS) {
        result[id] = state;
      }
    }
    return result;
  }

  /** Returns the N most recent alerts. */
  getAlerts(limit = 50) {
    return this._alerts.slice(0, Math.min(limit, MAX_ALERTS));
  }

  getStats() {
    const vehicles = this.getVehicles();
    return {
      ...this._stats,
      activeVehicles: Object.keys(vehicles).length,
      totalTelemetry: this._stats.telemetryReceived,
      totalAlerts:    this._stats.alertsReceived,
    };
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  _onMessage(topic, buffer) {
    let payload;
    try { payload = JSON.parse(buffer.toString()); } catch { return; }

    if (topic.startsWith('telemetry/vehicle/')) {
      this._handleTelemetry(payload);
    } else if (topic.startsWith('alerts/vehicle/')) {
      this._handleAlert(payload);
    }
  }

  _handleTelemetry(payload) {
    if (!payload.vehicle_id) return;

    const prev  = this._vehicles.get(payload.vehicle_id);
    const state = { ...payload, _lastSeen: Date.now(), _prevLat: prev?.lat, _prevLon: prev?.lon };

    this._vehicles.set(payload.vehicle_id, state);
    this._stats.telemetryReceived++;

    this.emit('telemetry', state);
    this.emit('stats', this.getStats());
  }

  _handleAlert(alert) {
    const entry = { ...alert, _receivedAt: Date.now() };
    this._alerts.unshift(entry);
    if (this._alerts.length > MAX_ALERTS) this._alerts.pop();
    this._stats.alertsReceived++;

    this.emit('alert', entry);
  }
}

module.exports = { MqttBridge };
