import React from 'react';
import { useApp } from '../context/AppContext.jsx';
import { formatTime } from '../utils/formatters.js';

/**
 * StatusBar — top HUD status bar (matches Stitch "Advanced Driving HUD" top section)
 * Shows: brand, WS/MQTT status, time
 */
export default function StatusBar({ title = 'V2X GUARDIAN' }) {
  const { state } = useApp();
  const now = new Date();

  const wsPillClass = {
    connected:  'pill-connected',
    connecting: 'pill-connecting',
    offline:    'pill-offline',
  }[state.wsStatus] || 'pill-offline';

  const wsLabel = {
    connected:  'V2X LIVE',
    connecting: 'LINKING',
    offline:    'OFFLINE',
  }[state.wsStatus] || 'OFFLINE';

  return (
    <div style={styles.bar}>
      {/* Brand */}
      <div style={styles.brand}>
        <span className="icon icon-cyan" style={{ fontSize: 18 }}>shield</span>
        <span style={styles.brandText}>{title}</span>
      </div>

      {/* Status Pills */}
      <div style={styles.pills}>
        {/* MQTT pill */}
        <span className={`pill ${state.mqttConnected ? 'pill-connected' : 'pill-offline'}`}>
          <span className="pill-dot" />
          MQTT
        </span>

        {/* WS pill */}
        <span className={`pill ${wsPillClass}`}>
          <span className="pill-dot" />
          {wsLabel}
        </span>
      </div>

      {/* Clock */}
      <div style={styles.clock}>
        {now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}
      </div>
    </div>
  );
}

const styles = {
  bar: {
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'space-between',
    padding:        '10px 20px',
    background:     'var(--surface-container-low)',
    borderBottom:   '1px solid var(--outline-variant)',
    minHeight:      48,
    flexShrink:     0,
    zIndex:         'var(--z-base)',
  },
  brand: {
    display:    'flex',
    alignItems: 'center',
    gap:        6,
  },
  brandText: {
    fontFamily:    'var(--font-display)',
    fontSize:      13,
    fontWeight:    700,
    letterSpacing: '0.1em',
    color:         'var(--primary)',
  },
  pills: {
    display: 'flex',
    gap:     6,
  },
  clock: {
    fontFamily: 'var(--font-display)',
    fontSize:   13,
    fontWeight: 600,
    color:      'var(--on-surface-variant)',
    letterSpacing: '0.05em',
  },
};
