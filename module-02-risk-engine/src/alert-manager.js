'use strict';

/**
 * alert-manager.js
 *
 * Manages alert generation and rate-limiting.
 *
 * Responsibilities:
 *   1. Build a fully-formed alert payload from a prediction result
 *   2. Rate-limit: suppress duplicate alerts for the same vehicle pair
 *      within ALERT_COOLDOWN_S seconds
 *   3. Track alert history (for Module 04 Dashboard "Incident Analyst" panel)
 *   4. Decide which vehicles to alert (both A and B in a collision scenario)
 *
 * Alert payload structure (matches schemas/schemas.json from Module 01):
 *   { type, severity, target_vehicle_id, source_vehicle_id,
 *     timestamp, details, ttl, location }
 */

require('dotenv').config();

const { v4: uuidv4 } = require('uuid');
const logger = require('./logger');

const ALERT_COOLDOWN_S           = parseFloat(process.env.ALERT_COOLDOWN_S    || '8');   // Raised from 2→8s to reduce popup spam
const AMBULANCE_COOLDOWN_S       = parseFloat(process.env.AMBULANCE_COOLDOWN_S || '5');   // Short cooldown — scenario durations are 12-15s
const HISTORY_LIMIT    = 200;   // Keep last 200 alerts for analytics

class AlertManager {
  constructor() {
    // Rate limiter: pairKey → last alert timestamp (ms)
    this._lastAlertTime = new Map();
    // Per-type cooldown tracking (ambulance uses separate timer)
    this._lastAmbulanceTime = 0;

    // Full alert history for analytics
    this._history = [];

    this.stats = {
      generated: 0,
      suppressed: 0,
    };
  }

  /**
   * Determine if an alert should be sent for this vehicle pair.
   * Handles rate limiting — same pair won't be alerted more than once
   * per ALERT_COOLDOWN_S.
   *
   * @param {string} idA
   * @param {string} idB
   * @param {object} prediction  Result from collision-predictor.predict()
   * @param {object} stateA      Current vehicle state A
   * @param {object} stateB      Current vehicle state B
   * @returns {AlertPair|null}   { alertForA, alertForB } or null if suppressed
   *
   * @typedef {object} AlertPair
   * @property {object} alertForA  Alert payload targeting vehicle A
   * @property {object} alertForB  Alert payload targeting vehicle B
   */
  tryGenerateAlerts(idA, idB, prediction, stateA, stateB) {
    // Only create alerts above minimum risk threshold
    if (prediction.riskScore < 0.4) return null;

    const isAmbulance = prediction.alertType === 'ambulance_approaching';
    const nowMs       = Date.now();

    // Use separate cooldown for ambulance (shorter response, longer gap)
    if (isAmbulance) {
      if (nowMs - this._lastAmbulanceTime < AMBULANCE_COOLDOWN_S * 1000) {
        this.stats.suppressed++;
        return null;
      }
      this._lastAmbulanceTime = nowMs;
    }

    const pairKey  = this._pairKey(idA, idB);
    const lastTime = this._lastAlertTime.get(pairKey) || 0;

    if (!isAmbulance && nowMs - lastTime < ALERT_COOLDOWN_S * 1000) {
      this.stats.suppressed++;
      return null;  // Too soon — rate limited
    }

    // Record the alert time
    this._lastAlertTime.set(pairKey, nowMs);

    // Hazard location = midpoint between the two vehicles
    const hazardLocation = {
      lat: (stateA.lat + stateB.lat) / 2,
      lon: (stateA.lon + stateB.lon) / 2,
    };

    const now    = new Date().toISOString();
    const ttl    = Math.max(3, Math.min(15, Math.ceil(prediction.ttc)));

    // PRD-03 FR-01: Derive tier from risk_score
    const risk   = prediction.riskScore;
    const tier   = risk > 0.9 ? 1 : risk >= 0.6 ? 2 : risk >= 0.3 ? 3 : 4;

    // PRD-03 FR-02: expires_at — critical 5s, others 10s
    const expiryMs   = tier === 1 ? 5000 : 10000;
    const expires_at = new Date(Date.now() + expiryMs).toISOString();

    // PRD-03 FR-06: approximate distance between the two vehicles
    const distM = Math.round(prediction.minDist || 0);

    // Build alert for vehicle A (source = B)
    const alertForA = {
      alert_id:                   uuidv4(),
      type:                       prediction.alertType,
      severity:                   prediction.severity,
      tier,                       // PRD-03 FR-01
      risk_score:                 prediction.riskScore,
      target_vehicle_id:          idA,
      source_vehicle_id:          idB,
      source_vehicle_distance_m:  distM,
      timestamp:                  now,
      expires_at,                 // PRD-03 FR-02
      details:                    prediction.details,
      ttl,
      location: hazardLocation,
      meta: {
        risk_score:  prediction.riskScore,
        min_dist_m:  prediction.minDist,
        ttc_s:       prediction.ttc,
        closing_mps: prediction.closingSpd,
        direction:   prediction.direction,
        intersection_type: prediction.intersection_type || 'unknown',
        context_modifier: prediction.context_modifier || 1.0,
      },
    };

    // Build alert for vehicle B (source = A) — same details, swapped target/source
    const alertForB = {
      ...alertForA,
      alert_id:          uuidv4(),
      target_vehicle_id: idB,
      source_vehicle_id: idA,
    };

    // Store in history
    this._addToHistory(alertForA, alertForB);
    this.stats.generated += 2;

    logger.info(
      `[alert-manager] Alert generated: ${prediction.alertType.toUpperCase()} ` +
      `[${prediction.severity}|tier${tier}] pair:(${idA}↔${idB}) ` +
      `risk:${prediction.riskScore.toFixed(2)} dist:${distM}m ttc:${prediction.ttc.toFixed(1)}s`
    );

    return { alertForA, alertForB };
  }

  /**
   * Get the last N alerts for analytics (newest first).
   * @param {number} [n=10]
   * @returns {object[]}
   */
  getRecentAlerts(n = 10) {
    return this._history.slice(-n).reverse();
  }

  /**
   * Get stats about alert activity.
   */
  getStats() {
    return {
      ...this.stats,
      historySize: this._history.length,
      activePairs: this._lastAlertTime.size,
    };
  }

  // ─── Private ─────────────────────────────────────────────────────────────────

  _pairKey(idA, idB) {
    // Canonical ordering so (A,B) and (B,A) map to same key
    return [idA, idB].sort().join('|');
  }

  _addToHistory(alertForA, alertForB) {
    this._history.push(alertForA, alertForB);
    // Trim to HISTORY_LIMIT
    if (this._history.length > HISTORY_LIMIT) {
      this._history.splice(0, this._history.length - HISTORY_LIMIT);
    }
  }
}

module.exports = { AlertManager };
