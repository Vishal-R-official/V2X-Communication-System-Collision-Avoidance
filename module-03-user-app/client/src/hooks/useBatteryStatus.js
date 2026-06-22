/**
 * useBatteryStatus.js — Lightweight wrapper around the Web Battery API.
 *
 * Returns:
 *   { level: 0.0–1.0, charging: bool, supported: bool }
 *
 * Graceful fallback: if navigator.getBattery() is not supported (Firefox, Safari)
 * `supported` will be false and `level` will be 1.0 (no throttle applied).
 */
import { useState, useEffect } from 'react';

const DEFAULT_STATE = { level: 1.0, charging: true, supported: false };

export function useBatteryStatus() {
  const [battery, setBattery] = useState(DEFAULT_STATE);

  useEffect(() => {
    if (!navigator.getBattery) return; // API not available

    let batteryObj = null;

    const update = (b) => {
      setBattery({
        level:     b.level,
        charging:  b.charging,
        supported: true,
      });
    };

    navigator.getBattery().then((b) => {
      batteryObj = b;
      update(b);

      b.addEventListener('levelchange',    () => update(b));
      b.addEventListener('chargingchange', () => update(b));
    }).catch(() => {
      // Silently fall back to default (no throttle)
    });

    return () => {
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange',    () => {});
        batteryObj.removeEventListener('chargingchange', () => {});
      }
    };
  }, []);

  return battery;
}
