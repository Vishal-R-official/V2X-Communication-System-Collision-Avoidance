import React, { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import StatusBar from '../components/StatusBar.jsx';
import LiveMap from '../components/LiveMap.jsx';
import SpeedGauge from '../components/SpeedGauge.jsx';
import SimulationPanel from '../components/SimulationPanel.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';

/**
 * HUDPage — Main Driving HUD
 * Matches Stitch "Advanced Driving HUD" screen
 *
 * Layout:
 *  ┌─────────────────────┐
 *  │ StatusBar           │
 *  ├─────────────────────┤
 *  │ LiveMap  (55vh)     │
 *  ├─────────────────────┤
 *  │ SpeedGauge + data   │
 *  ├─────────────────────┤
 *  │ SimulationPanel     │
 *  └─────────────────────┘
 *  [AlertModal sits above all]
 */

export default function HUDPage() {
  const { state, actions } = useApp();
  const [simOpen, setSimOpen] = useState(false);

  // ─── Real-world Geolocation ───────────────────────────────────────────────
  // Automatically tracks and publishes telemetry unless a simulation is running
  useGeolocation(!state.simulation.running);

  // PRD-02 FR-05: offline state for bottom sheet
  const isOffline = state.wsStatus === 'offline';
  const queueSize = state.offlineQueueSize || 0;

  const tel = state.myTelemetry;
  let speed = tel?.speed ?? 0;
  let heading = tel?.heading ?? 0;
  const lat = tel?.location?.lat ?? tel?.lat;
  const lon = tel?.location?.lon ?? tel?.lon;

  // Active simulation info
  const sim = state.simulation;

  // ─── Simulation Fallback ────────────────────────────────────────────────────
  // If simulation is running, we prioritize simulated vehicle data for the HUD
  let isSimulated = false;
  let simFirst = null;
  if (sim.running) {
    const vehicles = Object.values(state.vehicles);
    // Try to find a simulated vehicle to represent "self"
    const simSelf = vehicles.find(v => {
      if (!v || !v.vehicle_id) return false;
      const upper = v.vehicle_id.toUpperCase();
      return upper.startsWith('VH_SIM_') || upper.startsWith('VH_NORTH') || 
             upper.startsWith('VH_HWY') || upper.startsWith('VH_USER');
    });
    
    if (simSelf) {
      speed   = simSelf?.speed   ?? speed;
      heading = simSelf?.heading ?? heading;
      isSimulated = true;
      simFirst = simSelf;
    }
  }

  // Display coordinates (prioritize sim if running)
  const displayLat = isSimulated ? simFirst?.location?.lat : lat;
  const displayLon = isSimulated ? simFirst?.location?.lon : lon;

  // Final safety check to prevent NaN from breaking UI/React
  const safeSpeed   = isNaN(speed) ? 0 : speed;
  const safeHeading = isNaN(heading) ? 0 : heading;
  const safeLat     = isNaN(displayLat) ? 0 : (displayLat ?? 0);
  const safeLon     = isNaN(displayLon) ? 0 : (displayLon ?? 0);

  // Filter out simulated vehicles for the "nearby" vehicle count if simulation is not running
  const isSimulatedId = (id) => {
    const upper = id.toUpperCase();
    return upper.startsWith('VH_SIM_') ||
           upper.startsWith('VH_NORTH') ||
           upper.startsWith('VH_EAST') ||
           upper.startsWith('VH_HWY') ||
           upper.startsWith('VH_MERGE') ||
           upper.startsWith('VH_AMB') ||
           upper.startsWith('VH_USER');
  };

  const activeVehicles = Object.keys(state.vehicles).filter((id) => {
    if (!sim.running && isSimulatedId(id)) {
      return false;
    }
    return true;
  });

  // Vehicle count from live data
  const vehicleCount = activeVehicles.length;

  // Render permission prompt if needed
  if (state.locationPermission === 'prompt') {
    return (
      <div style={styles.promptOverlay}>
        <div style={styles.promptCard}>
          <span className="icon" style={{ fontSize: 48, color: 'var(--primary)', marginBottom: 16 }}>
            location_on
          </span>
          <h2 style={styles.promptTitle}>Location Access Required</h2>
          <p style={styles.promptText}>
            V2X Guardian needs your location to detect nearby vehicles and calculate collision risks in real-time.
          </p>
          <div style={styles.promptActions}>
            <button 
              style={styles.promptBtnSecondary}
              onClick={() => actions.setLocationPermission('denied')}
            >
              USE DEMO MODE
            </button>
            <button 
              style={styles.promptBtnPrimary}
              onClick={() => {
                navigator.geolocation.getCurrentPosition(
                  () => actions.setLocationPermission('granted'),
                  () => actions.setLocationPermission('denied')
                );
              }}
            >
              ALLOW LOCATION
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="hud-layout">
      {/* Top status bar */}
      <StatusBar />

      {/* Live Map */}
      <div className="hud-map-container">
        <LiveMap height="100%" showSelf />

        {/* Scenario running banner */}
        {sim.running && (
          <div style={styles.simBanner}>
            <span style={styles.simDot} />
            <span style={styles.simLabel}>
              SIMULATION RUNNING · {sim.scenario?.toUpperCase().replace(/-/g, ' ')}
            </span>
          </div>
        )}
      </div>

      {/* Scrollable bottom panel */}
      <div className="hud-panel-container scroll-area">
        {/* Speed + compass row */}
        <div style={styles.gaugeRow}>
          <SpeedGauge speed={safeSpeed} maxSpeed={180} />

          <div style={styles.telemetryStack}>
            {/* Heading compass */}
            <div style={styles.compassBox}>
              <CompassDial heading={safeHeading} />
              <span style={styles.dataValue}>{Math.round(safeHeading)}°</span>
              <span style={styles.dataLabel}>HEADING</span>
            </div>

            {/* Vehicle count */}
            <div style={styles.dataBox}>
              <span className="icon" style={{ fontSize: 22, color: vehicleCount > 0 ? 'var(--primary)' : 'var(--outline)' }}>
                directions_car
              </span>
              <span style={styles.dataValue}>{vehicleCount}</span>
              <span style={styles.dataLabel}>NEARBY</span>
            </div>
          </div>
        </div>

        {/* Telemetry data strip */}
        <div style={styles.dataStrip}>
          <TelemetryCell label="LAT"  value={safeLat !== 0 ? safeLat.toFixed(4) : '---'} />
          <div style={styles.stripDivider} />
          <TelemetryCell label="LON"  value={safeLon !== 0 ? safeLon.toFixed(4) : '---'} />
          <div style={styles.stripDivider} />
          <TelemetryCell
            label="RATE"
            value={tel?._publishHz ?? '---'}
            color={tel?._publishHz === '5.0 Hz' ? 'var(--secondary)' : tel?._publishHz === '1.0 Hz' ? 'var(--primary)' : 'var(--on-surface-variant)'}
          />
          <div style={styles.stripDivider} />
          <BatteryCell level={tel?._batteryLevel} charging={tel?._batteryCharging} />
          {/* PRD-04: Connection Mode (Cloud vs BT/P2P) */}
          <div style={styles.dataCell}>
            <span style={styles.dataLabel}>MODE</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span className="icon" style={{ fontSize: 14, color: state.p2pActive ? 'var(--primary)' : 'var(--secondary)' }}>
                {state.p2pActive ? 'bluetooth_searching' : 'wifi'}
              </span>
              <span style={{ ...styles.dataValue, fontSize: 12, color: state.p2pActive ? 'var(--primary)' : 'var(--secondary)' }}>
                {state.p2pActive ? 'P2P' : 'CLOUD'}
              </span>
            </div>
          </div>
          <div style={styles.stripDivider} />
          {/* PRD-03 FR-03: Show active alerts and queued count */}
          <div style={styles.dataCell}>
            <span style={styles.dataLabel}>ALERTS</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ ...styles.dataValue, fontSize: 12 }}>{state.alerts.length}</span>
              {(state.alertQueue?.length > 0) && (
                <span style={{ background: 'var(--alert-warning)', color: '#000', padding: '0 4px', borderRadius: 4, fontSize: 9, fontWeight: 800, fontFamily: 'var(--font-body)' }}>
                  +{state.alertQueue.length}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Simulation panel toggle */}
        <button
          onClick={() => setSimOpen(v => !v)}
          style={styles.simToggle}
          id="sim-panel-toggle"
          aria-expanded={simOpen}
          aria-controls="simulation-panel"
        >
          <span className="icon icon-cyan" style={{ fontSize: 18 }}>play_circle</span>
          <span style={{ flex: 1, textAlign: 'left' }}>SIMULATION SCENARIOS</span>
          {sim.running && (
            <span style={styles.liveChip}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--secondary)', animation: 'pulse 1s infinite' }} />
              LIVE
            </span>
          )}
          <span className="icon" style={{ fontSize: 18, color: 'var(--outline)', transform: simOpen ? 'rotate(180deg)' : 'none', transition: 'transform 200ms ease' }}>
            expand_more
          </span>
        </button>

        {simOpen && (
          <div id="simulation-panel" style={styles.simPanel}>
            <SimulationPanel />
          </div>
        )}

        {/* PRD-02 FR-05: Offline Bottom Sheet */}
        {isOffline && (
          <div style={styles.offlineSheet}>
            <div style={styles.offlineSheetInner}>
              <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 18, color: '#ff8c69', lineHeight: 1 }}>
                wifi_off
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 700, color: '#ff8c69', letterSpacing: '0.05em' }}>
                  NO NETWORK · ALERTS PAUSED
                </div>
                <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'rgba(255,140,105,0.65)', marginTop: 2 }}>
                  Drive carefully. Reconnecting…{queueSize > 0 ? ` · ${queueSize} readings queued` : ''}
                </div>
              </div>
              <div style={styles.offlineDot} />
            </div>
          </div>
        )}

        {/* Bottom padding for nav */}
        <div style={{ height: 16 }} />
      </div>

    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function TelemetryCell({ label, value, color }) {
  return (
    <div style={styles.dataCell}>
      <span style={{ ...styles.dataValue, color: color || 'var(--on-surface)', fontSize: 12 }}>
        {value}
      </span>
      <span style={styles.dataLabel}>{label}</span>
    </div>
  );
}

function BatteryCell({ level, charging }) {
  // level: 0.0–1.0 | undefined if battery API unsupported
  if (level == null) return null;
  const pct   = Math.round(level * 100);
  const color = charging ? 'var(--secondary)'
              : level < 0.20 ? 'var(--error)'
              : level < 0.40 ? 'var(--alert-warning)'
              : 'var(--on-surface)';
  const icon  = charging ? '⚡' : level < 0.20 ? '🪫' : '🔋';
  return (
    <div style={styles.dataCell}>
      <span style={{ ...styles.dataValue, color, fontSize: 12 }}>
        {icon} {pct}%
      </span>
      <span style={styles.dataLabel}>BATTERY</span>
    </div>
  );
}

function CompassDial({ heading = 0 }) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return (
    <div style={{ position: 'relative', width: 56, height: 56 }}>
      {/* Outer ring */}
      <svg width="56" height="56" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r="26" fill="none" stroke="var(--surface-container-highest)" strokeWidth="2" />
        {/* Cardinal ticks */}
        {dirs.map((d, i) => {
          const angle = i * 45;
          const rad   = (angle - 90) * Math.PI / 180;
          const r1    = 20, r2 = 24;
          return (
            <line
              key={d}
              x1={28 + r1 * Math.cos(rad)} y1={28 + r1 * Math.sin(rad)}
              x2={28 + r2 * Math.cos(rad)} y2={28 + r2 * Math.sin(rad)}
              stroke={d === 'N' ? 'var(--primary)' : 'var(--outline-variant)'}
              strokeWidth={d.length === 1 ? 2 : 1}
              strokeLinecap="round"
            />
          );
        })}
        {/* Needle */}
        <g transform={`rotate(${heading}, 28, 28)`}>
          <polygon points="28,8 31,28 28,26 25,28" fill="var(--primary)" />
          <polygon points="28,48 31,28 28,30 25,28" fill="var(--outline)" />
        </g>
        {/* Center */}
        <circle cx="28" cy="28" r="3" fill="var(--surface-container-highest)" />
        <circle cx="28" cy="28" r="1.5" fill="var(--primary)" />
      </svg>
    </div>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = {
  simBanner: {
    position:       'absolute',
    bottom:         10,
    left:           10,
    zIndex:         1000,
    display:        'flex',
    alignItems:     'center',
    gap:            6,
    padding:        '5px 12px',
    borderRadius:   999,
    background:     'rgba(4,21,34,0.9)',
    border:         '1px solid rgba(97,222,138,0.3)',
    backdropFilter: 'blur(4px)',
    pointerEvents:  'none',
  },
  simDot: {
    width:       8,
    height:      8,
    borderRadius:'50%',
    background:  'var(--secondary)',
    animation:   'pulse 1s infinite',
    flexShrink:  0,
  },
  simLabel: {
    fontFamily:    'var(--font-display)',
    fontSize:      10,
    fontWeight:    700,
    color:         'var(--secondary)',
    letterSpacing: '0.08em',
  },
  gaugeRow: {
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
    gap:            16,
  },
  telemetryStack: {
    display:       'flex',
    flexDirection: 'column',
    gap:           12,
    flex:          1,
  },
  compassBox: {
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    gap:            4,
    background:     'var(--surface-container)',
    borderRadius:   12,
    padding:        '10px 8px',
    border:         '1px solid var(--outline-variant)',
  },
  dataBox: {
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    gap:            4,
    background:     'var(--surface-container)',
    borderRadius:   12,
    padding:        '10px 8px',
    border:         '1px solid var(--outline-variant)',
  },
  dataValue: {
    fontFamily:    'var(--font-display)',
    fontSize:      18,
    fontWeight:    700,
    color:         'var(--on-surface)',
    lineHeight:    1,
  },
  dataLabel: {
    fontFamily:    'var(--font-body)',
    fontSize:      9,
    fontWeight:    700,
    letterSpacing: '0.1em',
    color:         'var(--outline)',
    textTransform: 'uppercase',
  },
  dataStrip: {
    display:       'flex',
    alignItems:    'center',
    background:    'var(--surface-container)',
    borderRadius:  12,
    border:        '1px solid var(--outline-variant)',
    overflow:      'hidden',
    overflowX:     'auto',          // scroll on very small screens
    scrollbarWidth: 'none',         // Firefox hide
    msOverflowStyle: 'none',        // IE/Edge hide
    flexShrink:    0,
  },
  dataCell: {
    flex:           '0 0 auto',     // don't shrink; let strip scroll instead
    minWidth:       64,             // readable minimum
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    padding:        '10px 8px',
    gap:            3,
  },
  stripDivider: {
    width:      1,
    height:     36,
    background: 'var(--outline-variant)',
    flexShrink: 0,
  },
  simToggle: {
    display:       'flex',
    alignItems:    'center',
    gap:           10,
    padding:       '14px 16px',
    borderRadius:  12,
    border:        '1px solid var(--outline-variant)',
    background:    'var(--surface-container)',
    cursor:        'pointer',
    width:         '100%',
    fontFamily:    'var(--font-body)',
    fontSize:      12,
    fontWeight:    700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color:         'var(--on-surface-variant)',
    WebkitTapHighlightColor: 'transparent',
  },
  liveChip: {
    display:    'flex',
    alignItems: 'center',
    gap:        5,
    padding:    '2px 8px',
    borderRadius:999,
    background: 'rgba(39,174,96,0.15)',
    color:      'var(--secondary)',
    fontSize:   10,
    fontWeight: 700,
    border:     '1px solid rgba(97,222,138,0.3)',
    letterSpacing:'0.05em',
  },
  simPanel: {
    background:   'var(--surface-container-low)',
    borderRadius: 12,
    border:       '1px solid var(--outline-variant)',
    padding:      '4px 16px',
    animation:    'fade-in 200ms ease both',
  },
  // PRD-02 FR-05: Offline bottom sheet
  offlineSheet: {
    borderRadius:   12,
    overflow:       'hidden',
    animation:      'slide-up 300ms ease both',
    flexShrink:     0,
  },
  offlineSheetInner: {
    display:        'flex',
    alignItems:     'center',
    gap:            10,
    padding:        '12px 16px',
    background:     'rgba(192, 57, 43, 0.13)',
    border:         '1px solid rgba(255, 140, 105, 0.3)',
    borderRadius:   12,
    backdropFilter: 'blur(6px)',
  },
  offlineDot: {
    width:        8,
    height:       8,
    borderRadius: '50%',
    background:   '#ff8c69',
    flexShrink:   0,
    animation:    'pulse 1.5s infinite',
  },
  // Permission Prompt
  promptOverlay: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0, 16, 28, 0.9)',
    backdropFilter: 'blur(10px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    padding: 24,
  },
  promptCard: {
    background: 'var(--surface-container)',
    border: '1px solid var(--outline-variant)',
    borderRadius: 24,
    padding: 32,
    maxWidth: 400,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    boxShadow: '0 24px 48px rgba(0,0,0,0.5)',
    animation: 'fade-in-up 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
  },
  promptTitle: {
    fontFamily: 'var(--font-display)',
    fontSize: 24,
    fontWeight: 700,
    color: 'var(--on-surface)',
    margin: '0 0 12px 0',
  },
  promptText: {
    fontFamily: 'var(--font-body)',
    fontSize: 15,
    color: 'var(--on-surface-variant)',
    lineHeight: 1.5,
    margin: '0 0 32px 0',
  },
  promptActions: {
    display: 'flex',
    gap: 12,
    width: '100%',
  },
  promptBtnPrimary: {
    flex: 1,
    padding: '16px 0',
    background: 'var(--primary)',
    color: '#000',
    border: 'none',
    borderRadius: 12,
    fontFamily: 'var(--font-display)',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
  },
  promptBtnSecondary: {
    flex: 1,
    padding: '16px 0',
    background: 'transparent',
    color: 'var(--primary)',
    border: '1px solid var(--primary)',
    borderRadius: 12,
    fontFamily: 'var(--font-display)',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
  }
};

