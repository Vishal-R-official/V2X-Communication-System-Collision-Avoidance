'use strict';

/**
 * risk-engine.js
 *
 * The brain of the V2X system.
 *
 * Connects to Module 01's MQTT broker as an internal subscriber.
 * On every telemetry message:
 *   1. Update vehicle state cache
 *   2. Find all fresh vehicles within PROXIMITY_THRESHOLD_M metres
 *   3. For each nearby pair → run kinematic collision predictor
 *   4. If risk ≥ 0.4 → alert manager builds payloads → publish to alerts/vehicle/{id}
 *
 * The risk engine publishes alerts BACK onto the same broker.
 * Module 01's WS bridge fans those alerts to all WebSocket clients
 * (dashboard, mobile app, simulator outcome verifier).
 *
 * Performance: O(n²) pair checks — fine for demo scale (< 50 vehicles).
 * For production: add a spatial grid index to prune to O(k) nearby pairs.
 */

require('dotenv').config();

const mqtt   = require('mqtt');
const jwt    = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path   = require('path');

const { VehicleStateCache }  = require('./vehicle-state-cache');
const { predict }            = require('./collision-predictor');
const { AlertManager }       = require('./alert-manager');
const { distanceMeters }     = require(path.join(__dirname, '../../shared/kinematics'));
const logger                 = require('./logger');

const BROKER_URL           = `mqtt://${process.env.MQTT_BROKER_HOST || '127.0.0.1'}:${process.env.MQTT_BROKER_PORT || 1883}`;
const JWT_SECRET           = process.env.JWT_SECRET || 'v2x_super_secret_changeme_in_prod_32chars';
const PROXIMITY_THRESHOLD  = parseFloat(process.env.PROXIMITY_THRESHOLD_M || '500');

// ─── Risk Engine ─────────────────────────────────────────────────────────────

class RiskEngine {
  constructor() {
    this._client       = null;
    this._stateCache   = new VehicleStateCache();
    this._alertManager = new AlertManager();
    this._running      = false;

    this.stats = {
      telemetryReceived: 0,
      pairsEvaluated:   0,
      alertsPublished:  0,
      errors:           0,
      startTime:        null,
    };
  }

  /**
   * Start the risk engine — connect to broker, begin processing.
   * @returns {Promise<void>}
   */
  async start() {
    logger.info('[risk-engine] Connecting to MQTT broker...');
    await this._connectMqtt();
    this._running  = true;
    this.stats.startTime = new Date().toISOString();
    logger.info('[risk-engine] ✓ Risk Engine online — monitoring telemetry stream');
  }

  /**
   * Gracefully stop the engine.
   */
  async stop() {
    this._running = false;
    await new Promise((resolve) => {
      if (!this._client) return resolve();
      this._client.end(false, {}, resolve);
    });
    logger.info('[risk-engine] Stopped.');
  }

  /**
   * Expose recent alerts for analytics (consumed by Module 04 Dashboard).
   * @param {number} n
   */
  getRecentAlerts(n = 10) {
    return this._alertManager.getRecentAlerts(n);
  }

  getStats() {
    return {
      ...this.stats,
      cache:  { vehicles: this._stateCache.size, fresh: this._stateCache.getFreshAll().length },
      alerts: this._alertManager.getStats(),
    };
  }

  // ─── Private: MQTT Connection ───────────────────────────────────────────────

  _connectMqtt() {
    return new Promise((resolve, reject) => {
      // Risk engine uses __INTERNAL__ password — same bypass as the WS bridge
      const clientId = `risk-engine-${uuidv4().slice(0, 8)}`;

      this._client = mqtt.connect(BROKER_URL, {
        clientId,
        username:        'risk-engine',
        password:        '__INTERNAL__',
        clean:           true,
        reconnectPeriod: 3000,
        connectTimeout:  10000,
      });

      this._client.once('connect', () => {
        logger.info(`[risk-engine] Connected to broker (${clientId})`);

        // Subscribe to ALL vehicle telemetry
        this._client.subscribe('telemetry/#', { qos: 1 }, (err) => {
          if (err) return reject(err);
          logger.info('[risk-engine] Subscribed to telemetry/#');
          resolve();
        });
      });

      this._client.on('message', (topic, buffer) => {
        this._onTelemetry(topic, buffer);
      });

      this._client.on('error', (err) => {
        logger.error(`[risk-engine] MQTT error: ${err.message}`);
        this.stats.errors++;
        reject(err);
      });

      this._client.on('close', () => {
        if (this._running) {
          logger.warn('[risk-engine] Broker connection dropped — will reconnect');
        }
      });
    });
  }

  // ─── Private: Telemetry Processing ─────────────────────────────────────────

  /**
   * Called on every MQTT message on telemetry/#.
   * This is the hot path — must be fast and non-blocking.
   */
  async _onTelemetry(topic, buffer) {
    // Filter out status topics (e.g. telemetry/vehicle/VH001/status)
    const parts = topic.split('/');
    if (parts.length !== 3) return;   // Only process 'telemetry/vehicle/{id}'

    let telemetry;
    try {
      telemetry = JSON.parse(buffer.toString());
    } catch (_) {
      logger.warn(`[risk-engine] Malformed JSON on topic: ${topic}`);
      return;
    }

    // Required field check (broker schema validation already ran, but be safe)
    if (!telemetry.vehicle_id || !telemetry.location || telemetry.speed == null) return;

    this.stats.telemetryReceived++;

    // 1. Update state cache for this vehicle
    const updatedState = this._stateCache.update(telemetry);

    // 2. Find nearby fresh vehicles
    const freshVehicles = this._stateCache.getFreshAll();
    const nearbyPairs   = this._findNearbyPairs(updatedState, freshVehicles);

    if (nearbyPairs.length === 0) return;

    // 3. Evaluate each nearby pair
    for (const peerState of nearbyPairs) {
      this.stats.pairsEvaluated++;

      let prediction;
      try {
        prediction = predict(updatedState, peerState);
      } catch (err) {
        logger.error(`[risk-engine] Prediction error (${updatedState.vehicle_id}↔${peerState.vehicle_id}): ${err.message}`);
        this.stats.errors++;
        continue;
      }

      logger.debug(
        `[risk-engine] Pair (${updatedState.vehicle_id}↔${peerState.vehicle_id}) ` +
        `risk:${prediction.riskScore.toFixed(2)} minDist:${prediction.minDist.toFixed(0)}m ttc:${prediction.ttc.toFixed(1)}s`
      );

      // 4. PRD-06: Map-Aware Modifier (Overpass API)
      let modifierData = { type: 'unknown', modifier: 1.0 };
      if (prediction.riskScore >= 0.2) { // Only fetch if there is some baseline risk
        try {
          const { getRoadContext } = require('./road-context');
          modifierData = await getRoadContext(updatedState.lat, updatedState.lon);
          prediction.riskScore = Math.min(1.0, prediction.riskScore * modifierData.modifier);
        } catch (e) {
          logger.warn(`[risk-engine] Context fetch failed: ${e.message}`);
        }
      }
      
      prediction.intersection_type = modifierData.type;
      prediction.context_modifier = modifierData.modifier;

      // 5. Try to generate alerts (handles rate limiting internally)
      if (prediction.riskScore >= 0.4) {
        const alerts = this._alertManager.tryGenerateAlerts(
          updatedState.vehicle_id,
          peerState.vehicle_id,
          prediction,
          updatedState,
          peerState
        );

        if (alerts) {
          this._publishAlert(alerts.alertForA);
          this._publishAlert(alerts.alertForB);
        }
      }
    }
  }

  /**
   * Find all fresh vehicles within PROXIMITY_THRESHOLD_M of the given vehicle.
   * Excludes the vehicle itself.
   *
   * @param {object} vehicle   The updated vehicle
   * @param {object[]} all     All fresh vehicles
   * @returns {object[]}       Nearby vehicle states (excluding self)
   */
  _findNearbyPairs(vehicle, all) {
    const nearby = [];
    for (const other of all) {
      if (other.vehicle_id === vehicle.vehicle_id) continue;

      const dist = distanceMeters(
        vehicle.lat, vehicle.lon,
        other.lat, other.lon
      );

      if (dist <= PROXIMITY_THRESHOLD) {
        nearby.push(other);
      }
    }
    return nearby;
  }

  /**
   * Publish an alert payload to alerts/vehicle/{target_id} on the broker.
   * QoS 1 — at-least-once delivery to the target vehicle's subscription.
   *
   * @param {object} alert
   */
  _publishAlert(alert) {
    if (!this._client || !this._client.connected) {
      logger.warn('[risk-engine] Cannot publish alert — not connected');
      return;
    }

    const topic = `alerts/vehicle/${alert.target_vehicle_id}`;

    this._client.publish(topic, JSON.stringify(alert), { qos: 1, retain: false }, (err) => {
      if (err) {
        logger.error(`[risk-engine] Failed to publish alert: ${err.message}`);
        this.stats.errors++;
        return;
      }
      this.stats.alertsPublished++;
      logger.info(
        `[risk-engine] ✉ Alert → ${topic} [${alert.severity.toUpperCase()}] ${alert.type} | ${alert.details.slice(0, 80)}...`
      );
    });
  }
}

module.exports = { RiskEngine };
