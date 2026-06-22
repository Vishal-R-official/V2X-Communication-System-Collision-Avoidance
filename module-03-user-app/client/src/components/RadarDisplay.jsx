import React from 'react';
import { useApp } from '../context/AppContext.jsx';
import { haversine } from '../utils/formatters.js';

export default function RadarDisplay() {
  const { state } = useApp();
  const myTel = state.myTelemetry;
  const vehicles = Object.values(state.vehicles);

  // If no GPS, show empty radar
  if (!myTel) {
    return (
      <svg width="100%" height="100%" viewBox="0 0 300 120" preserveAspectRatio="xMidYMid slice">
        <circle cx="150" cy="150" r="140" fill="none" stroke="var(--outline-variant)" strokeWidth="1" strokeDasharray="4 4" />
        <circle cx="150" cy="150" r="90" fill="none" stroke="var(--outline-variant)" strokeWidth="1" strokeDasharray="4 4" />
        <circle cx="150" cy="150" r="40" fill="none" stroke="var(--outline-variant)" strokeWidth="1" strokeDasharray="4 4" />
        <circle cx="150" cy="150" r="4" fill="var(--primary-container)" />
        <text x="150" y="60" fill="var(--on-surface-muted)" fontSize="10" textAnchor="middle">WAITING FOR GPS</text>
      </svg>
    );
  }

  // Calculate positions relative to me
  // Top-down view: my heading is UP (0 degrees on screen)
  const MAX_RANGE = 500; // meters to edge of radar

  const points = vehicles.map(v => {
    if (v.vehicle_id === state.user?.vehicleId) return null;
    if (!v.location?.lat || !v.location?.lon) return null;

    const dist = haversine(myTel.lat, myTel.lon, v.location.lat, v.location.lon);
    if (dist > MAX_RANGE) return null;

    // Bearing from me to them
    const dLon = (v.location.lon - myTel.lon) * Math.PI / 180;
    const lat1 = myTel.lat * Math.PI / 180;
    const lat2 = v.location.lat * Math.PI / 180;

    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    let bearing = Math.atan2(y, x) * 180 / Math.PI;
    bearing = (bearing + 360) % 360;

    // Relative bearing (0 = straight ahead)
    const relBearing = (bearing - myTel.heading + 360) % 360;
    const relRad = (relBearing - 90) * Math.PI / 180; // SVG 0 is right, we want 0 is up

    // Map distance to SVG radius (center is 150,150)
    const r = (dist / MAX_RANGE) * 140;
    const px = 150 + r * Math.cos(relRad);
    const py = 150 + r * Math.sin(relRad);

    return { id: v.vehicle_id, type: v.type, px, py, dist };
  }).filter(Boolean);

  return (
    <svg width="100%" height="100%" viewBox="0 0 300 120" preserveAspectRatio="xMidYMid slice">
      {/* Grid rings */}
      <circle cx="150" cy="150" r="140" fill="none" stroke="var(--outline-variant)" strokeWidth="1" strokeDasharray="4 4" />
      <circle cx="150" cy="150" r="90" fill="none" stroke="var(--outline-variant)" strokeWidth="1" strokeDasharray="4 4" />
      <circle cx="150" cy="150" r="40" fill="none" stroke="var(--outline-variant)" strokeWidth="1" strokeDasharray="4 4" />
      
      {/* Me (center bottom since viewBox is 300x120 but center is 150,150) */}
      <circle cx="150" cy="150" r="6" fill="var(--primary-container)" />
      
      {/* Vehicles */}
      {points.map(p => (
        <circle 
          key={p.id} 
          cx={p.px} 
          cy={p.py} 
          r="4" 
          fill={p.type === 'emergency' ? 'var(--amber)' : 'var(--on-surface)'} 
        />
      ))}
    </svg>
  );
}
