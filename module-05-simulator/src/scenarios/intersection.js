'use strict';

/**
 * intersection.js — T-Intersection Near-Miss Scenario
 *
 * Two vehicles approach the same intersection at 90° to each other.
 * Timed to arrive at the crossing point simultaneously.
 *
 * Intersection point: lat=28.6315, lon=77.2167 (Connaught Place)
 *
 *   VH_NORTH heading=0°  (North), speed=60 km/h
 *     starts at lat=28.6295, lon=77.2167 — 220m south of intersection
 *     time-to-intersection = 220m / (60 × 1000/3600 m/s) = 220/16.67 ≈ 13.2s
 *
 *   VH_EAST  heading=90° (East),  speed=60 km/h
 *     starts at lat=28.6315, lon=77.2144 — 220m west of intersection
 *     time-to-intersection ≈ 220/16.67 ≈ 13.2s
 *
 * Expected: collision_warning or hazard_ahead to both vehicles by T=8s.
 */

const path = require('path');
const { projectPosition } = require(path.join(__dirname, '../../../shared/kinematics'));

const INTERSECTION = { lat: 28.6315, lon: 77.2167 };

module.exports = {
  name: 'T-Intersection Near-Miss',
  description:
    'Two vehicles converge on the same intersection from perpendicular directions at 60 km/h. ' +
    'Timed to arrive simultaneously. Collision warning expected before T=11s.',

  duration: 15,
  tickHz:   5,

  vehicles: [
    {
      vehicle_id:  'VH_NORTH',
      lat:          28.6295,          // 220m south of intersection
      lon:          INTERSECTION.lon,
      speed:        60,               // km/h
      heading:       0,               // True North
      acceleration:  0,
    },
    {
      vehicle_id:  'VH_EAST',
      lat:          INTERSECTION.lat,
      lon:          77.2144,          // 220m west of intersection
      speed:        60,               // km/h
      heading:      90,               // True East
      acceleration:  0,
    },
  ],

  /**
   * Constant velocity for both vehicles.
   */
  advance(vehicleId, state, dt, simTime) {
    const next = projectPosition(state.lat, state.lon, state.speed, state.heading, dt);
    return { ...state, lat: next.lat, lon: next.lon };
  },

  expectedAlerts: [
    { vehicleId: 'VH_NORTH', type: 'collision_warning', minSimTime: 3, maxSimTime: 12 },
    { vehicleId: 'VH_EAST',  type: 'collision_warning', minSimTime: 3, maxSimTime: 12 },
  ],
};
