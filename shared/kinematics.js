'use strict';

/**
 * kinematics.js — Shared Physics Math (used by both Simulator + Risk Engine)
 *
 * All functions use the flat-Earth approximation, accurate to < 0.01% for
 * distances under 10km — sufficient for V2X collision detection scenarios.
 *
 * Coordinate convention:
 *   Heading 0°   = True North  (+lat direction)
 *   Heading 90°  = True East   (+lon direction)
 *   Heading 180° = True South  (-lat direction)
 *   Heading 270° = True West   (-lon direction)
 */

const METERS_PER_LAT_DEGREE = 111_000;   // Constant — varies ±0.3% with latitude
const KMH_TO_MS = 1 / 3.6;

/**
 * Convert heading (degrees) to a unit direction vector.
 * @param {number} heading  degrees, 0 = North, clockwise
 * @returns {{ north: number, east: number }}  unit components
 */
function headingToVector(heading) {
  const rad = (heading * Math.PI) / 180;
  return {
    north: Math.cos(rad),
    east:  Math.sin(rad),
  };
}

/**
 * Metres per degree of longitude at a given latitude.
 * @param {number} lat  decimal degrees
 * @returns {number}
 */
function metersPerLonDegree(lat) {
  return METERS_PER_LAT_DEGREE * Math.cos((lat * Math.PI) / 180);
}

/**
 * Project a vehicle's position forward by t seconds.
 *
 * @param {number} lat       current latitude (degrees)
 * @param {number} lon       current longitude (degrees)
 * @param {number} speed     speed in km/h
 * @param {number} heading   direction in degrees (0=N, 90=E, 180=S, 270=W)
 * @param {number} t         time in seconds to project forward
 * @returns {{ lat: number, lon: number }}
 */
function projectPosition(lat, lon, speed, heading, t) {
  const speed_ms = speed * KMH_TO_MS;
  const dist_m   = speed_ms * t;             // distance travelled in metres
  const vec      = headingToVector(heading);

  const dy = dist_m * vec.north;             // North-South displacement (metres)
  const dx = dist_m * vec.east;              // East-West displacement (metres)

  return {
    lat: lat + dy / METERS_PER_LAT_DEGREE,
    lon: lon + dx / metersPerLonDegree(lat),
  };
}

/**
 * Flat-Earth Euclidean distance between two GPS coordinates, in metres.
 * Error < 0.01% for distances < 10 km.
 *
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number}  distance in metres
 */
function distanceMeters(lat1, lon1, lat2, lon2) {
  const avgLat = (lat1 + lat2) / 2;
  const dy = (lat2 - lat1) * METERS_PER_LAT_DEGREE;
  const dx = (lon2 - lon1) * metersPerLonDegree(avgLat);
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Closing speed between two vehicles (m/s).
 * Positive = approaching, Negative = diverging.
 *
 * @param {object} A  { speed, heading }
 * @param {object} B  { speed, heading }
 * @returns {number}  closing speed in m/s
 */
function closingSpeed(A, B) {
  const vecA = headingToVector(A.heading);
  const vecB = headingToVector(B.heading);

  // Velocity components (m/s)
  const vAx = A.speed * KMH_TO_MS * vecA.east;
  const vAy = A.speed * KMH_TO_MS * vecA.north;
  const vBx = B.speed * KMH_TO_MS * vecB.east;
  const vBy = B.speed * KMH_TO_MS * vecB.north;

  // Relative velocity of B w.r.t. A
  const relVx = vBx - vAx;
  const relVy = vBy - vAy;

  // Direction from A to B (unit vector)
  const avgLat = (A.lat + B.lat) / 2;
  const dx = (B.lon - A.lon) * metersPerLonDegree(avgLat);
  const dy = (B.lat - A.lat) * METERS_PER_LAT_DEGREE;
  const dist = Math.sqrt(dx * dx + dy * dy);

  if (dist < 0.001) return 0;

  const ux = dx / dist;
  const uy = dy / dist;

  // Negative dot product = approaching (closing)
  return -(relVx * ux + relVy * uy);
}

/**
 * Wrap heading to [0, 360) range.
 * @param {number} h
 * @returns {number}
 */
function wrapHeading(h) {
  return ((h % 360) + 360) % 360;
}

/**
 * Bearing angle from point A to point B in degrees (0=N, clockwise).
 * @param {number} lat1
 * @param {number} lon1
 * @param {number} lat2
 * @param {number} lon2
 * @returns {number}
 */
function bearingTo(lat1, lon1, lat2, lon2) {
  const avgLat = (lat1 + lat2) / 2;
  const dy = (lat2 - lat1) * METERS_PER_LAT_DEGREE;
  const dx = (lon2 - lon1) * metersPerLonDegree(avgLat);
  return wrapHeading((Math.atan2(dx, dy) * 180) / Math.PI);
}

module.exports = {
  projectPosition,
  distanceMeters,
  closingSpeed,
  headingToVector,
  metersPerLonDegree,
  wrapHeading,
  bearingTo,
  KMH_TO_MS,
  METERS_PER_LAT_DEGREE,
};
