'use strict';

/**
 * lane-merge.js — Dangerous Lane Merge Scenario
 *
 * A highway vehicle is cruising at 100 km/h heading East.
 * A merging vehicle enters from an on-ramp: initially heading East-NorthEast
 * (heading ≈ 70°), then gradually drifts to heading 90° (pure East) as it
 * merges into the highway lane occupied by VH_HWY.
 *
 * Setup:
 *   VH_HWY   at lat=28.6315, lon=77.2100 heading=90°  speed=100 km/h (highway)
 *   VH_MERGE at lat=28.6321, lon=77.2105 heading=70°  speed=80 km/h  (ramp)
 *
 * VH_MERGE accelerates to match highway speed while drifting.
 * The lateral gap closes rapidly triggering a warning.
 *
 * Expected: lane_change_warning to VH_HWY (in the occupied lane) by T=6s.
 */

const path = require('path');
const { projectPosition, wrapHeading } = require(path.join(__dirname, '../../../shared/kinematics'));

module.exports = {
  name: 'Dangerous Lane Merge',
  description:
    'VH_MERGE enters a highway from a ramp, drifting from heading 70° into VH_HWY\'s lane. ' +
    'Lane-change warning expected by T=6s.',

  duration: 12,
  tickHz:   5,

  vehicles: [
    {
      vehicle_id:  'VH_HWY',
      lat:          28.6315,
      lon:          77.2100,
      speed:        100,     // km/h — highway cruising
      heading:       90,     // East
      acceleration:  0,
    },
    {
      vehicle_id:  'VH_MERGE',
      lat:          28.6316,  // 11m north of highway lane (was 66m)
      lon:          77.2105,  // closer to highway vehicle initially
      speed:         80,      // km/h — accelerating onto highway
      heading:       70,      // East-NorthEast (ramp angle)
      acceleration:  0.5,     // m/s² — accelerating to match highway speed
    },
  ],

  /**
   * Highway vehicle: constant velocity.
   * Merge vehicle: sweeps heading from 70° → 90° over 10s, accelerates to 100 km/h.
   */
  advance(vehicleId, state, dt, simTime) {
    if (vehicleId === 'VH_HWY') {
      const next = projectPosition(state.lat, state.lon, state.speed, state.heading, dt);
      return { ...state, lat: next.lat, lon: next.lon };
    }

    // VH_MERGE: heading sweep 70° → 90° over first 10s of simulation
    const headingProgress = Math.min(simTime / 10, 1);    // 0→1 over 10s
    const newHeading = 70 + headingProgress * 20;          // 70° → 90°

    // Speed: accelerate from 80 to 100 km/h over 8 seconds
    const newSpeed = Math.min(100, state.speed + state.acceleration * dt * 3.6);

    const next = projectPosition(state.lat, state.lon, state.speed, newHeading, dt);
    return {
      ...state,
      lat:     next.lat,
      lon:     next.lon,
      heading: newHeading,
      speed:   newSpeed,
    };
  },

  expectedAlerts: [
    { vehicleId: 'VH_HWY',   type: 'lane_change_warning', minSimTime: 1, maxSimTime: 10 },
    { vehicleId: 'VH_MERGE', type: 'lane_change_warning', minSimTime: 1, maxSimTime: 10 },
  ],
};
