/**
 * useGeolocation.js — Adaptive GPS telemetry hook (PRD-01)
 *
 * Publish rate tiers (mirrors server-side AdaptiveSampler in module-01-telemetry):
 *   Speed < 5 km/h   → 0.2 Hz (5 000 ms)  — parked / near-stationary
 *   Speed 5–30 km/h  → 1.0 Hz (1 000 ms)  — city / slow
 *   Speed > 30 km/h  → 5.0 Hz   (200 ms)  — highway / fast
 *
 * Battery guard (applied when battery < 20% AND not charging):
 *   Parked  → 0.1 Hz (10 000 ms)
 *   City    → 0.5 Hz  (2 000 ms)
 *   Highway → 2.0 Hz    (500 ms)
 *
 * Extras:
 *   - Accuracy filter: skip publish if GPS accuracy > 50m (cold-start spam)
 *   - Heading smoothing: exponential moving average (α = 0.3)
 *   - Anti-jitter: coordinate lock < 5m drift while stationary
 *   - Speed snap: 0 km/h below 1 m/s
 */
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { useBatteryStatus } from './useBatteryStatus.js';

// ─── Rate tables ──────────────────────────────────────────────────────────────

/** Normal publish intervals by speed tier (ms) */
const NORMAL_INTERVALS = {
  parked:  5000,   // < 5 km/h
  city:    1000,   // 5–30 km/h
  highway:  200,   // > 30 km/h
};

/** Battery-saver intervals (< 20% and not charging) */
const BATTERY_INTERVALS = {
  parked:  10000,
  city:     2000,
  highway:   500,
};

/** Human-readable Hz labels for HUD display */
const HZ_LABELS = {
  normal:  { parked: '0.2 Hz', city: '1.0 Hz', highway: '5.0 Hz' },
  battery: { parked: '0.1 Hz', city: '0.5 Hz', highway: '2.0 Hz' },
};

function getTier(speedKmh) {
  if (speedKmh < 5)  return 'parked';
  if (speedKmh <= 30) return 'city';
  return 'highway';
}

function getInterval(speedKmh, batteryLevel, isCharging) {
  const tier       = getTier(speedKmh);
  const lowBattery = !isCharging && batteryLevel < 0.20;
  return (lowBattery ? BATTERY_INTERVALS : NORMAL_INTERVALS)[tier];
}

function getHzLabel(speedKmh, batteryLevel, isCharging) {
  const tier       = getTier(speedKmh);
  const lowBattery = !isCharging && batteryLevel < 0.20;
  return (lowBattery ? HZ_LABELS.battery : HZ_LABELS.normal)[tier];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const GPS_OPTIONS = {
  enableHighAccuracy: true,
  maximumAge:         0,      // Always get fresh position for raw hook
  timeout:            15000,
};

const ACCURACY_THRESHOLD = 5000;   // metres — skip if GPS is too coarse
const HEADING_ALPHA       = 0.3; // EMA smoothing factor
const JITTER_DISTANCE     = 5;   // metres — stationary lock radius
const MIN_SPEED_MS        = 1.0; // m/s  — snap to 0 below this

/** Haversine distance in metres */
function haversineM(lat1, lon1, lat2, lon2) {
  const R  = 6371e3;
  const p1 = lat1 * Math.PI / 180;
  const p2 = lat2 * Math.PI / 180;
  const dp = (lat2 - lat1) * Math.PI / 180;
  const dl = (lon2 - lon1) * Math.PI / 180;
  const a  = Math.sin(dp / 2) ** 2 +
             Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * useGeolocation
 * @param {boolean} active  — set false to pause (e.g. during simulation)
 */
export function useGeolocation(active = true) {
  const { actions } = useApp();
  const battery     = useBatteryStatus();

  // Refs that survive re-renders without causing effect re-runs
  const watchRef      = useRef(null);
  const lastPosRef    = useRef(null);   // { lat, lon }
  const pendingRef    = useRef(null);   // latest unprocessed GPS coords
  const timerRef      = useRef(null);
  const headingRef    = useRef(null);   // EMA heading
  const batteryRef    = useRef(battery);
  const sessionStatsRef = useRef({ active: false, distance: 0, maxSpeed: 0 });

  // Keep batteryRef in sync without triggering effect
  useEffect(() => { batteryRef.current = battery; }, [battery]);

  useEffect(() => {
    if (!active) return;

    // Check permissions and initialize GPS or demo fallback
    let permissionChecked = false;
    
    async function initGPS() {
      try {
        const status = await navigator.permissions.query({ name: 'geolocation' });
        actions.setLocationPermission(status.state);
        
        status.onchange = () => {
          actions.setLocationPermission(status.state);
          if (status.state === 'denied') {
             if (watchRef.current != null) {
               navigator.geolocation.clearWatch(watchRef.current);
               watchRef.current = null;
             }
             startDemoFallback();
          }
        };

        if (status.state === 'prompt') {
          // Do not start tracking until the user explicitly initiates it via UI
          return;
        }

        if (status.state === 'granted') {
          startTracking();
        } else if (status.state === 'denied') {
          startDemoFallback();
        }
      } catch (err) {
        // Fallback for browsers that don't support navigator.permissions well
        startTracking();
      }
    }

    function startTracking() {
      if (watchRef.current != null) return;
      actions.setLocationPermission('granted'); // Assume granted if it starts
      watchRef.current = navigator.geolocation.watchPosition(
        (pos) => { pendingRef.current = pos; },
        (err) => { 
          console.warn('[useGeolocation] GPS error:', err.message);
          if (err.code === err.PERMISSION_DENIED) {
            actions.setLocationPermission('denied');
            startDemoFallback();
          }
        },
        GPS_OPTIONS,
      );
    }

    // Generate dummy vehicles when GPS is denied
    function startDemoFallback() {
      // Inject some demo vehicles near a default location (Bengaluru)
      const DEMO_LAT = 12.9716;
      const DEMO_LON = 77.5946;
      
      // Inject demo self
      pendingRef.current = {
        coords: {
          latitude: DEMO_LAT,
          longitude: DEMO_LON,
          accuracy: 5,
          speed: 11.11, // 40 km/h
          heading: 90,
        }
      };

      // Also let's push some simulated vehicles into context
      // to make the map look alive
      actions.updateVehicles({
         'VH_DEMO_1': {
            vehicle_id: 'VH_DEMO_1',
            location: { lat: DEMO_LAT + 0.001, lon: DEMO_LON },
            speed: 30, heading: 180, type: 'car',
            timestamp: new Date().toISOString()
         },
         'VH_DEMO_2': {
            vehicle_id: 'VH_DEMO_2',
            location: { lat: DEMO_LAT, lon: DEMO_LON + 0.002 },
            speed: 50, heading: 270, type: 'car',
            timestamp: new Date().toISOString()
         },
         'VH_DEMO_3': {
            vehicle_id: 'VH_DEMO_3',
            location: { lat: DEMO_LAT - 0.0015, lon: DEMO_LON - 0.001 },
            speed: 0, heading: 0, type: 'truck',
            timestamp: new Date().toISOString()
         }
      });
    }

    initGPS();

    // ── Adaptive publish loop ─────────────────────────────────────────────────
    function scheduleNext() {
      const pos = pendingRef.current;

      if (pos) {
        const { latitude, longitude, accuracy } = pos.coords;
        let { speed, heading } = pos.coords;

        // 1. Accuracy filter
        if (accuracy > ACCURACY_THRESHOLD) {
          // GPS cold-start or poor signal — skip this sample
          reschedule(speed);
          return;
        }

        // 2. Speed snap
        speed = (speed == null || speed < MIN_SPEED_MS) ? 0 : speed * 3.6; // → km/h

        // 3. Anti-jitter: lock coordinates when stationary
        let lat = latitude;
        let lon = longitude;
        if (lastPosRef.current && speed === 0) {
          const dist = haversineM(lastPosRef.current.lat, lastPosRef.current.lon, lat, lon);
          if (dist < JITTER_DISTANCE) {
            lat = lastPosRef.current.lat;
            lon = lastPosRef.current.lon;
          }
        }
        lastPosRef.current = { lat, lon };

        // 4. Heading EMA smoothing
        if (heading == null) heading = headingRef.current ?? 0;
        if (headingRef.current == null) {
          headingRef.current = heading;
        } else {
          headingRef.current = HEADING_ALPHA * heading + (1 - HEADING_ALPHA) * headingRef.current;
        }
        const smoothHeading = headingRef.current;

        // 5. Build telemetry & dispatch
        const { level, charging } = batteryRef.current;
        actions.setMyTelemetry({
          location:     { lat, lon },
          lat,
          lon,
          speed,
          heading:      parseFloat(smoothHeading.toFixed(1)),
          accuracy,
          timestamp:    new Date().toISOString(),
          // Expose sampling metadata so HUD can display it
          _publishHz:   getHzLabel(speed, level, charging),
          _batteryLevel: level,
          _batteryCharging: charging,
        });

        // 6. Driving Session Tracking
        if (!sessionStatsRef.current.active && speed > 2) {
          sessionStatsRef.current = { active: true, distance: 0, maxSpeed: speed };
          actions.startSession(lat, lon);
        } else if (sessionStatsRef.current.active) {
          if (lastPosRef.current) {
            const distM = haversineM(lastPosRef.current.lat, lastPosRef.current.lon, lat, lon);
            sessionStatsRef.current.distance += (distM / 1000); // convert to km
          }
          if (speed > sessionStatsRef.current.maxSpeed) {
            sessionStatsRef.current.maxSpeed = speed;
          }
          actions.updateSession({
            distance: sessionStatsRef.current.distance,
            maxSpeed: sessionStatsRef.current.maxSpeed,
            lastLat: lat,
            lastLon: lon
          });
        }

        reschedule(speed);
      } else {
        // No GPS fix yet — retry in 1s
        timerRef.current = setTimeout(scheduleNext, 1000);
      }
    }

    function reschedule(speedKmh = 0) {
      const { level, charging } = batteryRef.current;
      const interval = getInterval(speedKmh, level, charging);
      timerRef.current = setTimeout(scheduleNext, interval);
    }

    // Kick off immediately
    scheduleNext();

    return () => {
      if (watchRef.current != null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
      if (timerRef.current != null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      pendingRef.current = null;
      lastPosRef.current = null;
      headingRef.current = null;
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ─── Utility exports (for HUD display, tests) ─────────────────────────────────
export { getHzLabel, getTier };
