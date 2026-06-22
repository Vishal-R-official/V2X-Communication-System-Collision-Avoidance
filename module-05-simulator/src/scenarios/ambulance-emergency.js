'use strict';

/**
 * ambulance-emergency.js — High-Urgency Emergency Vehicle Crossing
 * 
 * An ambulance is crossing an intersection at high speed while the user 
 * is approaching. This triggers a critical emergency vehicle alert.
 */

const path = require('path');
const { projectPosition } = require(path.join(__dirname, '../../../shared/kinematics'));

module.exports = {
  name: 'Ambulance Intersection Emergency',
  description: 
    'An ambulance is rushing across an intersection at 100 km/h. ' +
    'Critical emergency vehicle alert expected as paths converge.',

  duration: 12,
  tickHz:   5,

  vehicles: [
    {
      vehicle_id:  'VH_USER',
      lat:          28.6315,
      lon:          77.2100,
      speed:        50,      // km/h
      heading:       90,     // East
      type:         'car',
    },
    {
      vehicle_id:  'VH_AMB_EMG',
      lat:          28.6300, // South of VH_USER
      lon:          77.2110, // East of VH_USER
      speed:        100,     // km/h
      heading:       0,      // North
      type:         'ambulance',
    },
  ],

  advance(vehicleId, state, dt) {
    const next = projectPosition(state.lat, state.lon, state.speed, state.heading, dt);
    return { ...state, lat: next.lat, lon: next.lon };
  },

  expectedAlerts: [
    { vehicleId: 'VH_USER', type: 'ambulance_approaching', minSimTime: 1, maxSimTime: 10 },
  ],
};
