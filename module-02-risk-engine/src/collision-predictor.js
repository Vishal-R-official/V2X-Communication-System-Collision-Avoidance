'use strict';

/**
 * collision-predictor.js
 *
 * Kinematic collision prediction using the flat-Earth position projection.
 *
 * Algorithm:
 *   For each time step t ∈ [0, T_HORIZON] at resolution STEP:
 *     pos_A(t) = A.position + A.speed × A.heading_vector × t
 *     pos_B(t) = B.position + B.speed × B.heading_vector × t
 *     dist(t)  = flat-Earth distance between pos_A(t) and pos_B(t)
 *
 *   Find: t* = argmin dist(t)   (time of closest approach)
 *          d* = dist(t*)         (minimum predicted separation)
 *
 * Risk score formula (mathematically derived):
 *   If d* ≤ COLLISION_RADIUS: risk = 1.0  (definite collision)
 *   If d* ≥ ALERT_RADIUS:     risk = 0.0  (safe — no alert needed)
 *   Otherwise:
 *     distFactor = 1 − (d* − COLLISION_RADIUS) / (ALERT_RADIUS − COLLISION_RADIUS)
 *     timeFactor = max(0, 1 − t* / T_HORIZON)
 *     risk       = 0.65 × distFactor + 0.35 × timeFactor
 *
 * Rationale for weights (0.65 / 0.35):
 *   Distance dominates — two vehicles 5m apart are dangerous regardless of timing.
 *   Time amplifies urgency but doesn't override physical proximity.
 *
 * Alert type classification:
 *   headingDiff ≈ 180°              → collision_warning (head-on)
 *   headingDiff ≈ 90°               → collision_warning (crossing)
 *   headingDiff small + lateral < 20m → lane_change_warning (merge)
 *   otherwise                       → collision_warning (generic)
 */

require('dotenv').config();

const path = require('path');
const {
  projectPosition,
  distanceMeters,
  closingSpeed,
  wrapHeading,
} = require(path.join(__dirname, '../../shared/kinematics'));

const T_HORIZON        = parseFloat(process.env.PREDICTION_HORIZON_S  || '10');
const STEP             = parseFloat(process.env.PREDICTION_STEP_S      || '0.5');
const ALERT_RADIUS     = parseFloat(process.env.ALERT_RADIUS_M         || '80');
const COLLISION_RADIUS = parseFloat(process.env.COLLISION_RADIUS_M     || '10');

// ─── Core Prediction ─────────────────────────────────────────────────────────

/**
 * Predict the collision risk between two vehicles.
 *
 * @param {object} A  Vehicle state { lat, lon, speed, heading }
 * @param {object} B  Vehicle state { lat, lon, speed, heading }
 * @returns {PredictionResult}
 *
 * @typedef {object} PredictionResult
 * @property {number} riskScore    0.0–1.0
 * @property {number} minDist      minimum projected separation (metres)
 * @property {number} ttc          time-to-closest-approach (seconds)
 * @property {number} closingSpd   closing speed at current positions (m/s)
 * @property {string} alertType    recommended alert type
 * @property {string} severity     'critical' | 'high' | 'medium' | 'low'
 * @property {string} details      human-readable alert message
 */
function predict(A, B) {
  const cs          = closingSpeed(A, B);
  const currentDist = distanceMeters(A.lat, A.lon, B.lat, B.lon);
  const headingDiff = Math.abs(wrapHeading(A.heading - B.heading + 180) - 180);

  // ── PRD-06 FR-04: Relative Velocity Filter (Early Exit) ───────────────────
  // Convert speeds to km/h for the filter logic
  const speedAKmh = A.speed * 3.6;
  const speedBKmh = B.speed * 3.6;
  const closingSpdKmh = cs * 3.6;

  // 1. Skip if relative closing speed is very low (< 10 km/h) and they aren't right next to each other
  if (closingSpdKmh < 10 && currentDist > 50) {
    return { riskScore: 0, minDist: currentDist, ttc: T_HORIZON, closingSpd: cs, alertType: 'none', severity: 'low', details: 'Relative speed too low' };
  }

  // 2. Skip if distance > 500m and closing speed < 5 km/h
  if (currentDist > 500 && closingSpdKmh < 5) {
    return { riskScore: 0, minDist: currentDist, ttc: T_HORIZON, closingSpd: cs, alertType: 'none', severity: 'low', details: 'Too far' };
  }

  // 3. Skip if same direction and B is ahead and pulling away
  const dlat = B.lat - A.lat;
  const dlon = B.lon - A.lon;
  const bearing = (Math.atan2(dlon, dlat) * 180 / Math.PI + 360) % 360;
  const angleDiff = Math.abs(wrapHeading(bearing - A.heading));
  const isAhead = angleDiff < 45;
  if (headingDiff < 20 && isAhead && B.speed >= A.speed) {
    return { riskScore: 0, minDist: currentDist, ttc: T_HORIZON, closingSpd: cs, alertType: 'none', severity: 'low', details: 'Following safely' };
  }

  // ── PRD-06 FR-03: Adaptive Prediction Horizon ──────────────────────────────
  let adaptiveHorizon = 3;
  if (speedAKmh > 80 || speedBKmh > 80) adaptiveHorizon = 8;
  else if (speedAKmh > 30 || speedBKmh > 30) adaptiveHorizon = 5;
  const horizon = Math.min(T_HORIZON, adaptiveHorizon);

  // ── Step 1: Sample projected path at STEP intervals ──────────────────────
  let minDist = Infinity;
  let ttc     = horizon;

  for (let t = 0; t <= T_HORIZON; t += STEP) {
    const posA = projectPosition(A.lat, A.lon, A.speed, A.heading, t);
    const posB = projectPosition(B.lat, B.lon, B.speed, B.heading, t);
    const d    = distanceMeters(posA.lat, posA.lon, posB.lat, posB.lon);

    if (d < minDist) {
      minDist = d;
      ttc     = t;
    }
  }

  // ── Step 2: Refine around minimum with finer resolution ──────────────────
  // Bisect within ±STEP of t* at 1/10 resolution for better TTC accuracy
  if (ttc > 0 && ttc < horizon) {
    const fineStart = Math.max(0, ttc - STEP);
    const fineEnd   = Math.min(horizon, ttc + STEP);
    const fineStep  = STEP / 10;

    for (let t = fineStart; t <= fineEnd; t += fineStep) {
      const posA = projectPosition(A.lat, A.lon, A.speed, A.heading, t);
      const posB = projectPosition(B.lat, B.lon, B.speed, B.heading, t);
      const d    = distanceMeters(posA.lat, posA.lon, posB.lat, posB.lon);
      if (d < minDist) {
        minDist = d;
        ttc     = t;
      }
    }
  }

  // ── PRD-06 FR-03: CHAS Uncertainty Cone ───────────────────────────────────
  // uncertainty_radius(t) = 5 + (t * speed * 0.02)
  const uncertaintyA = 5 + (ttc * A.speed * 0.02);
  const uncertaintyB = 5 + (ttc * B.speed * 0.02);
  const totalUncertainty = uncertaintyA + uncertaintyB;
  
  // Effective distance subtracts the uncertainty cone radii
  const effectiveMinDist = Math.max(0, minDist - totalUncertainty);

  // ── Step 3: Compute risk score ────────────────────────────────────────────
  let riskScore;
  if (effectiveMinDist <= COLLISION_RADIUS) {
    riskScore = 1.0;
  } else if (effectiveMinDist >= ALERT_RADIUS) {
    riskScore = 0.0;
  } else {
    const distFactor = 1 - (effectiveMinDist - COLLISION_RADIUS) / (ALERT_RADIUS - COLLISION_RADIUS);
    const timeFactor = Math.max(0, 1 - ttc / horizon);
    riskScore = Math.min(1.0, 0.65 * distFactor + 0.35 * timeFactor);
  }

  // ── Proximity Radar Override (Track vehicles in radius or ahead) ──────────

  let forcedProximity = false;
  if (A.type === 'ambulance' || B.type === 'ambulance') {
    // Ambulance always forces high risk within 500m — regardless of kinematic score
    if (currentDist <= 500) {
      riskScore = Math.max(riskScore, 0.85); // Critical-tier ambulance alert
      forcedProximity = true;
    }
  } else if (riskScore < 0.4) { // Only override if kinematic risk is low
    if (currentDist <= 40) {
      riskScore = 0.55; // Force medium severity (nearby)
      forcedProximity = true;
    } else if (currentDist <= 120 && isAhead) {
      riskScore = 0.45; // Force medium severity (ahead)
      forcedProximity = true;
    }
  }

  // Direction classification
  let direction = 'CROSSING';
  if (angleDiff < 45) {
    direction = 'AHEAD';
  } else if (angleDiff > 135) {
    direction = 'BEHIND';
  }

  const { alertType, details } = classifyAlert(headingDiff, cs, minDist, ttc, currentDist, A, B);
  const severity = classifySeverity(riskScore, ttc, alertType);

  return {
    riskScore: parseFloat(riskScore.toFixed(4)),
    minDist:   parseFloat(minDist.toFixed(1)),
    ttc:       parseFloat(ttc.toFixed(2)),
    closingSpd: parseFloat(cs.toFixed(1)),
    alertType,
    severity,
    details,
    direction,
  };
}

// ─── Alert Classification ─────────────────────────────────────────────────────

/**
 * Classify alert type and generate a human-readable details message.
 * Uses heading geometry and closing speed to determine scenario type.
 */
function classifyAlert(headingDiff, closingSpd, minDist, ttc, currentDist, A, B) {
  if (A.type === 'ambulance' || B.type === 'ambulance') {
    return {
      alertType: 'ambulance_approaching',
      details: `Emergency vehicle approaching! Radar distance: ${currentDist.toFixed(0)}m. Yield right of way immediately.`,
    };
  }

  // Check if this was a forced proximity radar alert (low kinematic risk, high proximity)
  const dlat = B.lat - A.lat;
  const dlon = B.lon - A.lon;
  const bearing = (Math.atan2(dlon, dlat) * 180 / Math.PI + 360) % 360;
  const isAhead = Math.abs(wrapHeading(bearing - A.heading)) < 35;

  if (ttc >= T_HORIZON - 0.1 || minDist > ALERT_RADIUS) {
    if (currentDist <= 40) {
      return {
        alertType: 'proximity_warning',
        details: `Vehicle in close proximity. Radar distance: ${currentDist.toFixed(0)}m. Maintain awareness.`,
      };
    } else if (currentDist <= 120 && isAhead) {
      return {
        alertType: 'forward_collision_warning',
        details: `Vehicle detected ahead in your path. Radar distance: ${currentDist.toFixed(0)}m. Keep safe following distance.`,
      };
    }
  }
  // Same-direction with lateral drift → lane merge
  if (headingDiff < 30 && minDist < 15) {
    return {
      alertType: 'lane_change_warning',
      details:   `Vehicle merging into your lane. Lateral gap: ${minDist.toFixed(0)}m. ` +
                 `Predicted contact in ${ttc.toFixed(1)}s. Maintain lane position.`,
    };
  }

  // Near-opposite direction → head-on
  if (headingDiff > 150) {
    const speedSum = A.speed + B.speed;
    return {
      alertType: 'collision_warning',
      details:   `Head-on collision risk! Combined closing speed: ${speedSum.toFixed(0)} km/h. ` +
                 `Time to impact: ${ttc.toFixed(1)}s. Brake and steer right immediately.`,
    };
  }

  // Perpendicular (intersection)
  if (headingDiff > 60 && headingDiff < 120) {
    return {
      alertType: 'collision_warning',
      details:   `Cross-traffic collision risk at intersection. Both vehicles arrive in ~${ttc.toFixed(1)}s. ` +
                 `Reduce speed and prepare to yield.`,
    };
  }

  // Generic oblique approach
  return {
    alertType: 'collision_warning',
    details:   `Collision risk with nearby vehicle. Minimum predicted separation: ${minDist.toFixed(0)}m ` +
               `in ${ttc.toFixed(1)}s. Closing at ${closingSpd.toFixed(0)} m/s. Increase following distance.`,
  };
}

/**
 * Map risk score and TTC to alert severity.
 * @param {number} risk   0.0–1.0
 * @param {number} ttc    seconds
 * @param {string} type   alert type
 * @returns {'critical'|'high'|'medium'|'low'}
 */
function classifySeverity(risk, ttc, type) {
  if (type === 'ambulance_approaching') return 'critical';
  if (type === 'collision_warning' && risk > 0.8) return 'critical';
  
  if (risk < 0.1) return 'low'; // Safe, no alert
  if (risk >= 0.90 || ttc <= 2) return 'critical';
  if (risk >= 0.70 || ttc <= 4) return 'high';
  if (risk >= 0.50 || ttc <= 6) return 'medium';
  return 'low';
}

module.exports = { predict, classifyAlert, classifySeverity, T_HORIZON, ALERT_RADIUS, COLLISION_RADIUS };
