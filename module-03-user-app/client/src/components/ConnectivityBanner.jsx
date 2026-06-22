/**
 * ConnectivityBanner.jsx — PRD-02 FR-03
 *
 * Full 4-state connectivity pill per spec:
 *
 *   State                  | Label          | Color
 *   ---------------------- | -------------- | ------
 *   Cloud connected        | "V2X LIVE"     | Green  (auto-hides after 5s)
 *   Cloud reconnecting     | "Reconnecting" | Amber
 *   Offline — P2P active   | "Nearby only"  | Orange
 *   Offline — no peers     | "No coverage"  | Red
 *
 * Queued packet count is shown when buffering telemetry offline.
 * Mounted via portal so it floats above Leaflet + all page content.
 */
import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { useApp } from '../context/AppContext.jsx';

const HIDE_DELAY_MS = 5000;

// Derive one of 4 logical states from wsStatus + p2pActive flag
function getConnState(wsStatus, p2pActive) {
  if (wsStatus === 'connected')  return 'connected';
  if (wsStatus === 'connecting') return 'connecting';
  if (p2pActive)                 return 'nearby';
  return 'nocoverage';
}

const CONFIG = {
  connected: {
    label:  'V2X LIVE',
    color:  '#61de8a',
    bg:     'rgba(97,222,138,0.12)',
    border: 'rgba(97,222,138,0.30)',
    icon:   'wifi',
    spin:   false,
    hide:   true,
  },
  connecting: {
    label:  'Reconnecting',
    color:  '#feb300',
    bg:     'rgba(254,179,0,0.12)',
    border: 'rgba(254,179,0,0.35)',
    icon:   'sync',
    spin:   true,
    hide:   false,
  },
  nearby: {
    label:  'Nearby only',
    color:  '#ff8c00',
    bg:     'rgba(255,140,0,0.12)',
    border: 'rgba(255,140,0,0.35)',
    icon:   'bluetooth_searching',
    spin:   false,
    hide:   false,
  },
  nocoverage: {
    label:  'No coverage',
    color:  '#ff6b6b',
    bg:     'rgba(192,57,43,0.12)',
    border: 'rgba(192,57,43,0.35)',
    icon:   'wifi_off',
    spin:   false,
    hide:   false,
  },
};

function Banner() {
  const { state }      = useApp();
  const [visible, setVisible] = useState(false);
  const hideTimer      = useRef(null);

  // P2P is not yet wired to hardware; placeholder driven by a future flag on state
  const p2pActive  = state.p2pActive || false;
  const wsStatus   = state.wsStatus;
  const queueSize  = state.offlineQueueSize || 0;
  const connState  = getConnState(wsStatus, p2pActive);
  const cfg        = CONFIG[connState];

  useEffect(() => {
    clearTimeout(hideTimer.current);
    setVisible(true);
    if (cfg.hide) {
      hideTimer.current = setTimeout(() => setVisible(false), HIDE_DELAY_MS);
    }
    return () => clearTimeout(hideTimer.current);
  }, [connState, cfg.hide]);

  const showQueue = queueSize > 0 && (connState === 'nocoverage' || connState === 'nearby');

  return (
    <div
      style={{
        position:       'fixed',
        top:            0,
        left:           0,
        right:          0,
        zIndex:         99998,
        display:        'flex',
        justifyContent: 'center',
        pointerEvents:  'none',
        transition:     'opacity 400ms ease, transform 400ms ease',
        opacity:        visible ? 1 : 0,
        transform:      visible ? 'translateY(0)' : 'translateY(-100%)',
      }}
    >
      <div
        style={{
          display:        'flex',
          alignItems:     'center',
          gap:            6,
          margin:         '8px auto 0',
          padding:        '5px 14px',
          borderRadius:   999,
          background:     cfg.bg,
          border:         `1px solid ${cfg.border}`,
          backdropFilter: 'blur(10px)',
          boxShadow:      `0 2px 12px rgba(0,0,0,0.3), 0 0 0 1px ${cfg.border}`,
        }}
      >
        <span
          style={{
            fontFamily: 'Material Symbols Outlined',
            fontSize:   14,
            color:      cfg.color,
            lineHeight: 1,
            animation:  cfg.spin ? 'v2x-spin 1s linear infinite' : 'none',
          }}
        >
          {cfg.icon}
        </span>
        <span
          style={{
            fontFamily:    "'Inter', sans-serif",
            fontSize:      10,
            fontWeight:    700,
            color:         cfg.color,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
          }}
        >
          {cfg.label}
        </span>
        {showQueue && (
          <span
            style={{
              fontFamily:    "'Inter', sans-serif",
              fontSize:      9,
              fontWeight:    600,
              color:         cfg.color,
              opacity:       0.7,
              letterSpacing: '0.05em',
              paddingLeft:   4,
              borderLeft:    `1px solid ${cfg.border}`,
              marginLeft:    2,
            }}
          >
            {queueSize} queued
          </span>
        )}
      </div>
    </div>
  );
}

export default function ConnectivityBanner() {
  return ReactDOM.createPortal(<Banner />, document.body);
}
