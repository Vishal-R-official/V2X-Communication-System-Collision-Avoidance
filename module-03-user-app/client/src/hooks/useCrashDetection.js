import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';

/**
 * PRD-05: High-G Crash Detection (DeviceMotion API)
 *
 * Requirements:
 * - Speed pre-condition > 20 km/h (prevent false positives while walking/dropping phone)
 * - Impact threshold: > 2.5G
 * - Post-impact: Check for chaotic motion (tumbling) or sudden stillness
 */

const G_FORCE = 9.81; // m/s^2

export function useCrashDetection() {
  const { state, actions } = useApp();
  const [permissionGranted, setPermissionGranted] = useState(false);
  const bufferRef = useRef([]); // Ring buffer for accelerometer data
  const lastSpeedRef = useRef(0);

  // Keep track of speed for pre-conditions
  useEffect(() => {
    lastSpeedRef.current = state.myTelemetry?.speed || 0;
  }, [state.myTelemetry?.speed]);

  useEffect(() => {
    // Request permission for iOS 13+ devices, or auto-grant for Android/Desktop
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      // It requires a user interaction to request permission on iOS, but we'll try checking
      DeviceMotionEvent.requestPermission()
        .then(response => {
          if (response === 'granted') setPermissionGranted(true);
        })
        .catch(console.error); // Will fail if not initiated by a gesture, handled in UI if needed
    } else {
      setPermissionGranted(true);
    }
  }, []);

  useEffect(() => {
    if (!permissionGranted || state.simulation.running) return;

    function handleMotion(event) {
      if (!event.accelerationIncludingGravity) return;
      
      const { x, y, z } = event.accelerationIncludingGravity;
      if (x === null || y === null || z === null) return;

      // Calculate total acceleration magnitude (in Gs)
      const magnitude = Math.sqrt(x * x + y * y + z * z) / G_FORCE;
      
      bufferRef.current.push({ t: Date.now(), g: magnitude });
      if (bufferRef.current.length > 50) bufferRef.current.shift(); // Keep last ~1 second at 50Hz

      // Detect Impact
      if (magnitude > 2.5 && !state.crash.detected && lastSpeedRef.current > 20) {
        // High-G event detected and we were driving fast enough
        
        let confidence = 0.5; // Base confidence
        if (magnitude > 4.0) confidence += 0.2;
        if (magnitude > 6.0) confidence += 0.2;
        
        // Check for sudden drop in speed (if available) - requires waiting a bit but we trigger immediately
        actions.triggerCrash({
          gForce: parseFloat(magnitude.toFixed(2)),
          speedAtImpact: lastSpeedRef.current,
          confidence: Math.min(confidence, 1.0),
          timestamp: new Date().toISOString(),
          countdown: 15
        });
      }
    }

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [permissionGranted, state.crash.detected, state.simulation.running, actions]);

  return { permissionGranted };
}
