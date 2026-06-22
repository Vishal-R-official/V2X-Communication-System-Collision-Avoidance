'use strict';

/**
 * ambulance.js — Emergency Vehicle Approaching Scenario
 *
 * A user vehicle is cruising, and an ambulance is approaching rapidly from behind.
 *
 * Setup:
 *   VH_USER  at lat=28.6315, lon=77.2100 heading=90°  speed=60 km/h
 *   VH_AMB   at lat=28.6315, lon=77.2085 heading=90°  speed=120 km/h
 *
 * Physics:
 *   Gap is around 150 meters.
 *   Closing speed is 60 km/h (16.6 m/s).
 *   The ambulance will catch up in ~9 seconds.
 *
 * Expected outcome: CRITICAL ambulance_approaching alert.
 */

const path = require('path');
const { projectPosition } = require(path.join(__dirname, '../../../shared/kinematics'));

module.exports = {
  name: 'Emergency Vehicle Approaching',
  description:
    'An ambulance is approaching rapidly from behind at 120 km/h while the user is cruising at 60 km/h. ' +
    'Expected to trigger an emergency vehicle alert.',

  duration: 15,
  tickHz:   5,

  vehicles: [
    {
      vehicle_id:  'VH_USER',
      lat:          28.6315,
      lon:          77.2100,
      speed:        60,      // km/h
      heading:       90,     // East
      acceleration:  0,
    },
    {
      vehicle_id:  'VH_AMB',
      lat:          28.6315,
      lon:          77.2085, // Behind VH_USER
      speed:        120,     // km/h
      heading:       90,     // East
      acceleration:  0,
      type:         'ambulance',
    },
  ],

  advance(vehicleId, state, dt) {
    const next = projectPosition(state.lat, state.lon, state.speed, state.heading, dt);
    return { ...state, lat: next.lat, lon: next.lon };
  },

  expectedAlerts: [
    { vehicleId: 'VH_USER', type: 'ambulance_approaching', minSimTime: 1, maxSimTime: 12 },
  ],
};
