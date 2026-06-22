/**
 * WarningBanner.jsx — PRD-03 FR-02 / PRD-04 Warning Tier
 *
 * 60dp amber banner that slides from the top of the screen for Tier-2
 * (Warning) alerts. Auto-dismisses after 5 seconds. Does not block the map.
 * Rendered via portal above all content (z-index 9000).
 */
import React, { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import { useApp } from '../context/AppContext.jsx';

const AUTO_DISMISS_MS = 5000;

function Banner() {
  const { state, actions } = useApp();
  const timer = useRef(null);
  const banner = state.warningBanner; // { message, icon, distance_m, _id }

  useEffect(() => {
    if (!banner) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => actions.dismissWarningBanner(), AUTO_DISMISS_MS);
    return () => clearTimeout(timer.current);
  }, [banner?._id]); // eslint-disable-line

  if (!banner) return null;

  const dist = banner.distance_m != null ? `${Math.round(banner.distance_m)}m away` : '';

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-label={`Warning: ${banner.message}`}
      style={{
        position:       'fixed',
        top:            0,
        left:           0,
        right:          0,
        zIndex:         9000,
        height:         60,
        display:        'flex',
        alignItems:     'center',
        gap:            12,
        padding:        '0 20px',
        background:     'rgba(30, 18, 0, 0.96)',
        borderBottom:   '2px solid #FFA500',
        boxShadow:      '0 4px 24px rgba(255,165,0,0.3)',
        backdropFilter: 'blur(8px)',
        animation:      'warning-slide-in 300ms cubic-bezier(0.34,1.56,0.64,1) both',
      }}
    >
      {/* Icon */}
      <span
        style={{
          fontFamily: 'Material Symbols Outlined',
          fontSize:   26,
          color:      '#FFA500',
          lineHeight: 1,
          flexShrink: 0,
        }}
      >
        {banner.icon || 'warning_amber'}
      </span>

      {/* Text */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontFamily:    "'Inter', var(--font-body, sans-serif)",
          fontSize:      13,
          fontWeight:    700,
          color:         '#FFD580',
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          lineHeight:    1.2,
        }}>
          {banner.message}
        </div>
        {dist && (
          <div style={{
            fontFamily: "'Inter', var(--font-body, sans-serif)",
            fontSize:   11,
            color:      'rgba(255,213,128,0.65)',
            marginTop:  2,
          }}>
            {dist}
          </div>
        )}
      </div>

      {/* Dismiss */}
      <button
        onClick={() => { clearTimeout(timer.current); actions.dismissWarningBanner(); }}
        aria-label="Dismiss warning"
        style={{
          background: 'transparent',
          border:     'none',
          color:      'rgba(255,213,128,0.6)',
          cursor:     'pointer',
          padding:    4,
          display:    'flex',
          flexShrink: 0,
        }}
      >
        <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 20 }}>close</span>
      </button>

      {/* Progress bar */}
      <div style={{
        position:   'absolute',
        bottom:     0,
        left:       0,
        height:     2,
        background: '#FFA500',
        animation:  `warning-progress ${AUTO_DISMISS_MS}ms linear forwards`,
      }} />
    </div>
  );
}

export default function WarningBanner() {
  return ReactDOM.createPortal(<Banner />, document.body);
}
