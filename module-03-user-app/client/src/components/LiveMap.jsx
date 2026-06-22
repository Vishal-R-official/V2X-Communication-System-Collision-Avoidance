import React, { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApp } from '../context/AppContext.jsx';
import { formatSpeed, headingToCompass, formatRelativeTime } from '../utils/formatters.js';

// ─── Fix Leaflet default icon path issue with Vite ─────────────────────────
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// ─── Vehicle SVG Icon Factory ────────────────────────────────────────────────

/**
 * Create a rotatable arrow icon for a vehicle
 * @param {'self'|'other'} role
 * @param {number} heading  degrees (0=North)
 * @param {number|null} alertTier   1=Critical, 2=Warning, null=None
 * @param {boolean} stale   whether this vehicle's data is >3s old
 */
function makeVehicleIcon(role, heading = 0, alertTier = null, stale = false) {
  // PRD-04: Tier-based colours
  const isSelf = role === 'self';
  let color = '#00D4E8'; // Default Cyan
  let glow  = '#70EEFF';
  
  if (stale) {
    color = '#556677';
    glow  = '#334455';
  } else if (isSelf) {
    color = '#FFD700';
    glow  = '#FFD700';
  } else if (alertTier === 1) {
    color = '#FF3333'; // Critical Red
    glow  = '#FF0000';
  } else if (alertTier === 2) {
    color = '#FFA500'; // Warning Amber
    glow  = '#FF8C00';
  }

  const size = isSelf ? 32 : alertTier === 1 ? 40 : alertTier === 2 ? 36 : 26;
  const opacity = stale ? 0.45 : 1;
  const showPulse = alertTier === 1 && !stale;

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" opacity="${opacity}">
      <defs>
        <filter id="glow${role}${stale ? 's' : ''}">
          <feGaussianBlur stdDeviation="2" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        ${showPulse ? `
        <radialGradient id="pulseGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#FF3333" stop-opacity="0.8"/>
          <stop offset="100%" stop-color="#FF3333" stop-opacity="0"/>
        </radialGradient>
        ` : ''}
      </defs>
      ${showPulse ? `<circle cx="${size/2}" cy="${size/2}" r="${size/2 - 2}" fill="url(#pulseGrad)"><animate attributeName="r" values="${size/2-6};${size/2};${size/2-6}" dur="1s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.8;0;0.8" dur="1s" repeatCount="indefinite"/></circle>` : ''}
      <g transform="rotate(${heading}, ${size/2}, ${size/2})" filter="url(#glow${role}${stale ? 's' : ''})">
        <polygon points="${size/2},${size*0.1} ${size*0.7},${size*0.8} ${size/2},${size*0.65} ${size*0.3},${size*0.8}" fill="${color}" stroke="#041522" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="${size/2}" cy="${size/2}" r="3" fill="#041522"/>
      </g>
      ${stale ? `<rect x="0" y="${size-8}" width="${size}" height="8" rx="2" fill="rgba(80,100,110,0.85)"/><text x="${size/2}" y="${size-1}" text-anchor="middle" font-size="6" font-family="sans-serif" fill="#aaa" font-weight="bold">STALE</text>` : ''}
    </svg>`;

  return L.divIcon({
    html:        `<div style="width:${size}px;height:${size}px">${svg}</div>`,
    className:   '',
    iconSize:    [size, size],
    iconAnchor:  [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

// ─── Self-vehicle pulsing circle ─────────────────────────────────────────────

function SelfPulse({ position }) {
  return (
    <>
      <Circle
        center={position}
        radius={12}
        pathOptions={{ color: '#FFD700', fillColor: '#FFD700', fillOpacity: 0.15, weight: 1.5 }}
      />
      <Circle
        center={position}
        radius={4}
        pathOptions={{ color: '#FFD700', fillColor: '#FFD700', fillOpacity: 0.6, weight: 0 }}
      />
    </>
  );
}

// ─── Auto-pan to follow self ─────────────────────────────────────────────────

function MapFollower({ position, zoom }) {
  const map = useMap();
  const firstRef = useRef(true);

  useEffect(() => {
    if (!position) return;
    if (firstRef.current) {
      map.setView(position, zoom, { animate: false });
      firstRef.current = false;
    } else {
      map.panTo(position, { animate: true, duration: 0.5 });
    }
  }, [position, zoom, map]);

  return null;
}

function ResizeMap() {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

// ─── LiveMap Component ───────────────────────────────────────────────────────

// Default center: Connaught Place, New Delhi (used in all scenarios)
const DEFAULT_CENTER = [28.6280, 77.2167];
const DEFAULT_ZOOM   = 16;

export function isSimulatedVehicleId(id, runningSimulation = false, myVehicleId = null) {
  if (!id) return false;
  const upper = id.toUpperCase();
  if (runningSimulation && myVehicleId && upper === myVehicleId.toUpperCase()) {
    return true;
  }
  return upper.startsWith('VH_SIM_') ||
         upper.startsWith('VH_NORTH') ||
         upper.startsWith('VH_EAST') ||
         upper.startsWith('VH_HWY') ||
         upper.startsWith('VH_MERGE') ||
         upper.startsWith('VH_AMB') ||
         upper.startsWith('VH_USER');
}

export default function LiveMap({ height = '100%', showSelf = true }) {
  const { state } = useApp();
  const vehicles  = state.vehicles;
  const myVehicleId = state.user?.vehicleId;

  const isSimulated = (id) => isSimulatedVehicleId(id, state.simulation.running, myVehicleId);

  // Collect all vehicle positions, filtering out simulated ones if simulation is not running
  const vehicleEntries = Object.entries(vehicles).filter(([id]) => {
    // Show simulated vehicles if simulation is running, or if we are in demo mode (permission denied)
    const allowSim = state.simulation.running || state.locationPermission === 'denied';
    if (!allowSim && isSimulated(id)) {
      return false;
    }
    return true;
  });

  // Find self position for auto-pan
  const selfVehicle = myVehicleId ? vehicles[myVehicleId] : null;
  const myTelLoc    = state.myTelemetry?.location;
  
  // Determine where the map should focus
  let targetPos = null;

  if (state.simulation.running) {
    // If a scenario is running, ignore the user's real GPS and focus on the action
    const simVehicles = vehicleEntries.filter(([id]) => isSimulated(id));
    if (simVehicles.length > 0 && simVehicles[0][1].location) {
      targetPos = [simVehicles[0][1].location.lat, simVehicles[0][1].location.lon];
    }
  }

  if (!targetPos) {
    // Fallback strictly to user's device GPS first, then registered vehicle GPS
    if (myTelLoc?.lat && !isNaN(myTelLoc.lat)) {
      targetPos = [myTelLoc.lat, myTelLoc.lon];
    } else if (selfVehicle?.location?.lat && !isNaN(selfVehicle.location.lat)) {
      targetPos = [selfVehicle.location.lat, selfVehicle.location.lon];
    } else {
      // Don't arbitrarily center on other random vehicles unless explicitly requested
      targetPos = null;
    }
  }

  // Track active alerts to map back to vehicles (for tier coloring)
  const vehicleAlerts = new Map(); // vehicleId -> max tier (1 or 2)
  for (const a of state.alerts.slice(0, 10)) {
    if (a.target_vehicle_id) {
      const existing = vehicleAlerts.get(a.target_vehicle_id) || 4;
      if (a.tier < existing) vehicleAlerts.set(a.target_vehicle_id, a.tier);
    }
  }

  // PRD-04: Stale data detection — 3s threshold
  const now = Date.now();
  const STALE_THRESHOLD_MS = 3_000;
  const isStale = (vehicle) => {
    if (vehicle?._localReceivedAt) {
      return (now - vehicle._localReceivedAt) > STALE_THRESHOLD_MS;
    }
    if (!vehicle?.timestamp) return false;
    return (now - new Date(vehicle.timestamp).getTime()) > STALE_THRESHOLD_MS;
  };
  const staleCount = vehicleEntries.filter(([_, vehicle]) => isStale(vehicle)).length;

  // PRD-04: Speed-based auto-zoom
  const currentSpeed = state.myTelemetry?.speed ?? 0;
  let targetZoom = 16;
  if (currentSpeed > 80) targetZoom = 12;
  else if (currentSpeed > 30) targetZoom = 14;

  // Simulation path lines (connect consecutive positions of same vehicle)
  const [paths, setPaths] = useState({});
  useEffect(() => {
    vehicleEntries.forEach(([id, v]) => {
      if (!v?.location) return;
      setPaths(prev => {
        const existing = prev[id] || [];
        const pt = [v.location.lat, v.location.lon];
        // Only push if moved
        const last = existing[existing.length - 1];
        if (last && last[0] === pt[0] && last[1] === pt[1]) return prev;
        return { ...prev, [id]: [...existing.slice(-80), pt] }; // keep last 80 points
      });
    });
  }, [vehicles]); // eslint-disable-line

  // Path colors per vehicle
  const pathColors = ['#00D4E8', '#61DE8A', '#FFD4B5', '#FF8C00', '#70EEFF'];

  return (
    <div style={{ height, width: '100%', borderRadius: 'var(--radius-md)', overflow: 'hidden', position: 'relative' }}>
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        style={{ height: '100%', width: '100%' }}
        zoomControl
        attributionControl
      >
        {/* Dark tile layer — CartoDB Dark Matter */}
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>'
          subdomains="abcd"
          maxZoom={20}
        />

        {/* Auto-follow self vehicle or simulation */}
        {targetPos && <MapFollower position={targetPos} zoom={targetZoom} />}
        <ResizeMap />

        {/* Render all vehicles */}
        {vehicleEntries.map(([id, vehicle], idx) => {
          if (!vehicle?.location) return null;
          const pos      = [vehicle.location.lat, vehicle.location.lon];
          if (isNaN(pos[0]) || isNaN(pos[1])) return null; // Prevent Leaflet crash
          const isSelf   = id === myVehicleId;
          const tier  = vehicleAlerts.get(id) || null;
          const vehicleStale = isStale(vehicle);
          const icon     = makeVehicleIcon(isSelf ? 'self' : 'other', vehicle.heading || 0, tier, vehicleStale);
          const pathColor = pathColors[idx % pathColors.length];

          return (
            <React.Fragment key={id}>
              {/* Trail path */}
              {paths[id] && paths[id].length > 1 && (
                <Polyline
                  positions={paths[id]}
                  pathOptions={{
                    color:   vehicleStale ? '#445566' : pathColor,
                    weight:  2,
                    opacity: vehicleStale ? 0.25 : 0.5,
                    dashArray: (isSelf && !vehicleStale) ? null : '4 4',
                  }}
                />
              )}

              {/* Self pulse ring & Alert Radius */}
              {isSelf && (
                <>
                  <SelfPulse position={pos} />
                  <Circle
                    center={pos}
                    radius={state.settings?.alertRadius || 500}
                    pathOptions={{ color: '#00D4E8', fillColor: '#00D4E8', fillOpacity: 0.03, weight: 1, dashArray: '5 10' }}
                  />
                </>
              )}

              {/* Vehicle marker */}
              <Marker 
                position={pos} 
                icon={icon}
                zIndexOffset={isSelf ? 1000 : tier === 1 ? 900 : tier === 2 ? 800 : 0}
              >
                <Popup className="v2x-popup">
                  <div style={{ minWidth: 160 }}>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, color: isSelf ? '#FFD700' : 'var(--primary)', marginBottom: 6 }}>
                      {isSelf ? '★ ' : ''}{id}
                    </div>
                    {vehicleStale && (
                      <div style={{ marginBottom: 6, padding: '3px 8px', background: 'rgba(80,100,110,0.3)', borderRadius: 4, fontSize: 10, color: '#aabbcc', fontWeight: 700, letterSpacing: '0.08em' }}>
                        ⏱ STALE DATA — last seen {formatRelativeTime(vehicle.timestamp)}
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11 }}>
                      <span style={{ color: 'var(--on-surface-variant)' }}>Speed</span>
                      <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{Math.round(vehicle.speed || 0)} km/h</span>
                      <span style={{ color: 'var(--on-surface-variant)' }}>Heading</span>
                      <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{headingToCompass(vehicle.heading)}</span>
                      <span style={{ color: 'var(--on-surface-variant)' }}>Lat</span>
                      <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{vehicle.location.lat.toFixed(5)}</span>
                      <span style={{ color: 'var(--on-surface-variant)' }}>Lon</span>
                      <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{vehicle.location.lon.toFixed(5)}</span>
                      {vehicle.acceleration != null && (
                        <>
                          <span style={{ color: 'var(--on-surface-variant)' }}>Accel</span>
                          <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{vehicle.acceleration.toFixed(2)} m/s²</span>
                        </>
                      )}
                    </div>
                    <div style={{ marginTop: 6, fontSize: 10, color: vehicleStale ? '#aabbcc' : 'var(--outline)' }}>
                      {formatRelativeTime(vehicle.timestamp)}
                    </div>
                    {tier != null && (
                      <div style={{ marginTop: 6, padding: '3px 6px', background: 'rgba(192,57,43,0.2)', borderRadius: 4, fontSize: 10, color: '#ff6b6b', fontWeight: 700 }}>
                        ⚠ ACTIVE ALERT
                      </div>
                    )}
                  </div>
                </Popup>
              </Marker>
            </React.Fragment>
          );
        })}

        {/* If the device has real GPS but is not in the MQTT vehicles list, show a ghost marker */}
        {!selfVehicle && myTelLoc?.lat && !isNaN(myTelLoc.lat) && !isNaN(myTelLoc.lon) && (
          <React.Fragment key="device-ghost">
            <SelfPulse position={[myTelLoc.lat, myTelLoc.lon]} />
            <Circle
              center={[myTelLoc.lat, myTelLoc.lon]}
              radius={state.settings?.alertRadius || 500}
              pathOptions={{ color: '#00D4E8', fillColor: '#00D4E8', fillOpacity: 0.03, weight: 1, dashArray: '5 10' }}
            />
            <Marker position={[myTelLoc.lat, myTelLoc.lon]} icon={makeVehicleIcon('self', state.myTelemetry?.heading || 0, false)}>
              <Popup className="v2x-popup">
                <div style={{ minWidth: 160 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, color: '#FFD700', marginBottom: 6 }}>
                    ★ DEVICE GPS
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11 }}>
                    <span style={{ color: 'var(--on-surface-variant)' }}>Speed</span>
                    <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{Math.round(state.myTelemetry?.speed || 0)} km/h</span>
                    <span style={{ color: 'var(--on-surface-variant)' }}>Heading</span>
                    <span style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{headingToCompass(state.myTelemetry?.heading || 0)}</span>
                  </div>
                  <div style={{ marginTop: 6, fontSize: 10, color: 'var(--alert-warning)' }}>
                    Not broadcasting to network
                  </div>
                </div>
              </Popup>
            </Marker>
          </React.Fragment>
        )}

        {/* Empty state overlay */}
        {vehicleEntries.length === 0 && !myTelLoc?.lat && (
          <div style={{
            position:       'absolute',
            inset:          0,
            display:        'flex',
            flexDirection:  'column',
            alignItems:     'center',
            justifyContent: 'center',
            background:     'rgba(4,21,34,0.7)',
            zIndex:         1000,
            pointerEvents:  'none',
            gap:            8,
          }}>
            <span style={{ fontSize: 36, opacity: 0.3 }}>📡</span>
            <p style={{ color: 'var(--on-surface-variant)', fontSize: 12, fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              No vehicles detected
            </p>
            <p style={{ color: 'var(--outline)', fontSize: 11 }}>
              Run a simulation or connect a vehicle
            </p>
          </div>
        )}
      </MapContainer>

      {/* Vehicle count overlay */}
      {vehicleEntries.length > 0 && (
        <div style={{
          position:  'absolute',
          top:       10,
          right:     10,
          zIndex:    1000,
          background:'rgba(4,21,34,0.85)',
          border:    '1px solid var(--outline-variant)',
          borderRadius:'var(--radius)',
          padding:   '4px 10px',
          display:   'flex',
          alignItems:'center',
          gap:       6,
          backdropFilter: 'blur(4px)',
        }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--primary)', display: 'block', boxShadow: '0 0 6px var(--primary)' }} />
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 11, fontWeight: 700, color: 'var(--primary)', letterSpacing: '0.05em' }}>
            {vehicleEntries.length} VEHICLE{vehicleEntries.length !== 1 ? 'S' : ''}
          </span>
          {staleCount > 0 && (
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, fontWeight: 700, color: '#aabbcc', letterSpacing: '0.05em', marginLeft: 4, opacity: 0.8 }}>
              · {staleCount} STALE
            </span>
          )}
        </div>
      )}
    </div>
  );
}
