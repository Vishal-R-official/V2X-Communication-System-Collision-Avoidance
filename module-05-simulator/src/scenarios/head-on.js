'use strict';

/**
 * head-on.js — Head-On Collision Scenario
 *
 * Two vehicles on a perfectly converging course.
 * Both driving on the same axis (lon=77.2167), approaching each other.
 *
 * Setup:
 *   VH_SIM_A  at lat=28.6300 heading=0°   (North)  speed=80 km/h
 *   VH_SIM_B  at lat=28.6360 heading=180°  (South)  speed=80 km/h
 *
 * Physics:
 *   Gap         = (28.6360 - 28.6300) × 111,000 m ≈ 666 m
 *   Closing spd = 80 + 80 = 160 km/h = 44.4 m/s
 *   TTC         ≈ 666 / 44.4 ≈ 15 s
 *
 *   Risk engine looks 10s ahead → will detect collision threat
 *   when remaining gap < 44.4 × 10 = 444 m →  at T ≈ 5s into scenario.
 *
 * Expected outcome: CRITICAL collision_warning alert to both vehicles
 *   between simulated T=4s and T=14s.
 */

const path = require('path');
const { projectPosition, wrapHeading } = require(path.join(__dirname, '../../../shared/kinematics'));

const ORIGIN_LON = 77.2167;  // Connaught Place longitude

module.exports = {
  name: 'Head-On Collision',
  description:
    'Two vehicles approaching each other head-on at 80 km/h each on the same axis. ' +
    'Combined closing speed: 160 km/h. TTC ≈ 15s. Risk engine must fire by T=14s.',

  duration: 16,   // simulated seconds (just past the theoretical collision point)
  tickHz:   5,    // 5 ticks per simulated second = 200ms resolution

  vehicles: [
    {
      vehicle_id:  'VH_SIM_A',
      lat:          28.6300,
      lon:          ORIGIN_LON,
      speed:        80,      // km/h
      heading:       0,      // North
      acceleration:  0,
    },
    {
      vehicle_id:  'VH_SIM_B',
      lat:          28.6360,
      lon:          ORIGIN_LON,
      speed:        80,      // km/h
      heading:     180,      // South
      acceleration:  0,
    },
  ],

  /**
   * Physics advance — constant velocity, straight line.
   * @param {string} vehicleId
   * @param {object} state    current state
   * @param {number} dt       simulated seconds since last tick
   * @param {number} simTime  total simulated seconds elapsed
   * @returns {object}        next state
   */
  advance(vehicleId, state, dt) {
    const next = projectPosition(state.lat, state.lon, state.speed, state.heading, dt);
    return { ...state, lat: next.lat, lon: next.lon };
  },

  // Both vehicles must receive a collision_warning between T=4s and T=14s
  expectedAlerts: [
    { vehicleId: 'VH_SIM_A', type: 'collision_warning', minSimTime: 4, maxSimTime: 14 },
    { vehicleId: 'VH_SIM_B', type: 'collision_warning', minSimTime: 4, maxSimTime: 14 },
  ],
};
