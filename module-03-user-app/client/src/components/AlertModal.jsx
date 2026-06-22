import React, { useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { useApp } from '../context/AppContext.jsx';
import { alertIcon, alertTypeLabel, formatRelativeTime } from '../utils/formatters.js';

/**
 * AlertModal — Full-screen overlay for real-time safety alerts
 * Rendered via ReactDOM.createPortal to document.body so it sits
 * ABOVE Leaflet's z-index layers (which go up to ~800).
 *
 * Maps alert types to Stitch screens:
 *   collision_warning    → "Collision Alert v3"   (RED)
 *   emergency_vehicle /
 *   ambulance            → "Ambulance Alert v3"   (AMBER)
 *   lane_change_warning /
 *   aggressive_driver    → "Aggressive Driver v2" (ORANGE)
 */

const DISMISS_TIMEOUT = 12000;

function getAlertConfig(alert) {
  const t = (alert?.type || alert?.alert_type || '').toLowerCase();

  if (t.includes('collision') || t.includes('head_on')) {
    return {
      variant:   'collision',
      bg:        'rgba(192,57,43,0.97)',
      border:    '#c0392b',
      accent:    '#FF6B6B',
      glow:      'rgba(192,57,43,0.4)',
      icon:      'warning',
      title:     'COLLISION WARNING',
      subtitle:  'IMMEDIATE THREAT DETECTED',
      flash:     true,
    };
  }
  if (t.includes('ambulance') || t.includes('emergency') || t.includes('fire')) {
    return {
      variant:   'ambulance',
      bg:        'rgba(14, 20, 25, 0.95)', // V3 background
      border:    '#feb300', // V3 Amber
      accent:    '#feb300',
      glow:      'rgba(254, 179, 0, 0.4)',
      icon:      'ambulance',
      title:     'EMERGENCY VEHICLE DETECTED',
      subtitle:  'YIELD RIGHT OF WAY',
      flash:     true,
    };
  }
  if (t.includes('lane_change') || t.includes('merge')) {
    return {
      variant:   'lane',
      bg:        'rgba(6, 18, 32, 0.98)',
      border:    '#FF8C00',
      accent:    '#FFD4B5',
      glow:      'rgba(255,140,0,0.3)',
      icon:      'merge_type',
      title:     'LANE MERGE WARNING',
      subtitle:  'VEHICLE ENTERING YOUR LANE',
      flash:     false,
    };
  }
  if (t.includes('aggressive') || t.includes('speeding')) {
    return {
      variant:   'aggressive',
      bg:        'rgba(6, 18, 32, 0.98)',
      border:    '#FF8C00',
      accent:    '#FFD4B5',
      glow:      'rgba(255,140,0,0.3)',
      icon:      'speed',
      title:     'AGGRESSIVE DRIVER',
      subtitle:  'ERRATIC VEHICLE NEARBY',
      flash:     false,
    };
  }
  return {
    variant:   'generic',
    bg:        'rgba(6, 18, 32, 0.98)',
    border:    '#00d4e8',
    accent:    '#70eeff',
    glow:      'rgba(0,212,232,0.2)',
    icon:      'notifications_active',
    title:     'V2X ALERT',
    subtitle:  'SAFETY NOTIFICATION',
    flash:     false,
  };
}

function MetricTile({ label, value, accent }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.07)',
      borderRadius: 12,
      padding: '12px 18px',
      textAlign: 'center',
      minWidth: 80,
      border: `1px solid rgba(255,255,255,0.08)`,
    }}>
      <div style={{ color: accent, fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700, lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ color: 'rgba(200,220,240,0.45)', fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', marginTop: 4, fontFamily: "'Inter', sans-serif" }}>
        {label}
      </div>
    </div>
  );
}

function AlertModalContent({ alert, state, onDismiss }) {
  const config = getAlertConfig(alert);
  const timerRef    = useRef(null);
  const rafRef      = useRef(null);
  const startRef    = useRef(Date.now());
  const [progress, setProgress] = React.useState(100);

  // PRD-03/04 Auto-dismiss logic: expires_at or risk_score < 0.7
  useEffect(() => {
    const checkTimer = setInterval(() => {
      const isExpired = alert.expires_at_local
        ? alert.expires_at_local < Date.now()
        : alert.expires_at && new Date(alert.expires_at).getTime() < Date.now();

      if (isExpired) {
        onDismiss();
      } else if (alert.target_vehicle_id && state?.vehicles) {
        const targetVeh = state.vehicles[alert.target_vehicle_id];
        // If we have live risk data on this vehicle and it dropped below 0.7, safe to dismiss
        if (targetVeh?.risk_score != null && targetVeh.risk_score < 0.7) {
          onDismiss();
        }
      }
    }, 500);
    return () => clearInterval(checkTimer);
  }, [alert, state, onDismiss]);

  useEffect(() => {
    startRef.current = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startRef.current;
      const pct = Math.max(0, 100 - (elapsed / DISMISS_TIMEOUT) * 100);
      setProgress(pct);
      if (pct > 0) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    timerRef.current = setTimeout(onDismiss, DISMISS_TIMEOUT);
    return () => {
      clearTimeout(timerRef.current);
      cancelAnimationFrame(rafRef.current);
    };
  }, [onDismiss]); // eslint-disable-line

  const ttc  = alert?.ttc_seconds ?? alert?.ttc;
  const dist = alert?.distance_m  ?? alert?.distance;
  const sev  = alert?.severity || '';
  const vid  = alert?.target_vehicle_id || alert?.vehicle_id || '';
  const details = alert?.details || alert?.message || '';
  const isCollision = config.variant === 'collision';

  if (config.variant === 'ambulance') {
    const direction = alert.meta?.direction || 'BEHIND';
    const ttc = Math.round(alert.meta?.ttc_s || 0);
    const action = direction === 'BEHIND' ? 'MOVE TO LEFT LANE' : 'REDUCE SPEED & YIELD';
    const actionIcon = direction === 'BEHIND' ? 'arrow_left_alt' : 'slow_motion_video';

    return (
      <div
        className="v2x-alert-premium"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'radial-gradient(circle at center, rgba(254, 179, 0, 0.15) 0%, rgba(14, 20, 25, 1) 70%)',
          padding: '24px',
          color: '#dde3ea',
          fontFamily: "'Space Grotesk', sans-serif",
          overflow: 'hidden',
          animation: 'v2x-modal-in 250ms cubic-bezier(0.16,1,0.3,1) both',
        }}
        role="alertdialog"
      >
        {/* Flashing amber border overlay */}
        <div style={{
          position: 'absolute', inset: 0,
          border: '4px solid #feb300',
          animation: 'v2x-flash-border 0.8s ease infinite',
          pointerEvents: 'none',
          zIndex: 2,
        }} />

        {/* HUD Grid Background */}
        <div style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.05,
          pointerEvents: 'none',
          backgroundImage: 'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
          backgroundSize: '40px 40px'
        }} />

        {/* Corner accents */}
        <CornerAccent pos="top-left"     color="#feb300" />
        <CornerAccent pos="top-right"    color="#feb300" />
        <CornerAccent pos="bottom-left"  color="#feb300" />
        <CornerAccent pos="bottom-right" color="#feb300" />

        {/* Emergency Badge */}
        <div style={{
          position: 'absolute',
          top: '40px',
          left: '50%',
          transform: 'translateX(-50%)',
          border: '1px solid #feb300',
          background: 'rgba(14, 20, 25, 0.5)',
          padding: '8px 16px',
          borderRadius: '4px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          animation: 'v2x-flash-border 0.8s ease infinite',
          zIndex: 3,
        }}>
          <span className="material-symbols-outlined" style={{ color: '#feb300', fontVariationSettings: "'FILL' 1" }}>warning</span>
          <span style={{ fontSize: '11px', fontWeight: '600', color: '#feb300', letterSpacing: '0.15em', textTransform: 'uppercase' }}>EMERGENCY VEHICLE DETECTED</span>
        </div>

        {/* Central Compass/Ambulance Array */}
        <div style={{ position: 'relative', width: '256px', height: '256px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '40px' }}>
          <div style={{ position: 'absolute', inset: 0, border: '1px solid rgba(132, 147, 150, 0.2)', transform: 'rotate(45deg)', borderRadius: '12px' }} />
          <div style={{ position: 'absolute', inset: 0, border: '1px solid rgba(132, 147, 150, 0.2)', borderRadius: '12px' }} />
          
          {/* Direction Indicator */}
          <div style={{
            position: 'absolute',
            bottom: '-20px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#feb300',
            color: '#432c00',
            padding: '4px 12px',
            borderRadius: '4px',
            fontSize: '11px',
            fontWeight: '700',
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            zIndex: 20
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
              {direction === 'BEHIND' ? 'arrow_downward' : direction === 'AHEAD' ? 'arrow_upward' : 'sync_alt'}
            </span>
            {direction}
          </div>

          {/* Pulsing Ambulance Icon */}
          <div style={{
            position: 'relative',
            zIndex: 10,
            background: '#0e1419',
            border: '2px solid #feb300',
            borderRadius: '50%',
            width: '128px',
            height: '128px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 40px rgba(254, 179, 0, 0.3)',
            animation: 'v2x-pulse 1.5s ease-in-out infinite'
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: '64px', color: '#feb300', fontVariationSettings: "'FILL' 1" }}>ambulance</span>
          </div>
        </div>

        {/* ETA */}
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div style={{ fontSize: '11px', color: '#bac9cc', letterSpacing: '0.15em', marginBottom: '8px' }}>INTERCEPT ETA</div>
          <div style={{ fontSize: '48px', fontWeight: '700', color: '#feb300', display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '8px' }}>
            {String(ttc).padStart(2, '0')}
            <span style={{ fontSize: '24px', color: '#849396', fontWeight: '500' }}>SEC</span>
          </div>
        </div>

        {/* Details message */}
        {alert.details && (
          <p style={{
            fontSize: '13px', color: 'rgba(186,201,204,0.85)', textAlign: 'center',
            maxWidth: '360px', lineHeight: 1.5, marginBottom: '16px',
            fontFamily: "'Inter', sans-serif",
          }}>
            {alert.details}
          </p>
        )}

        {/* Action Card */}
        <div style={{
          width: '100%',
          maxWidth: '400px',
          background: 'rgba(10, 15, 20, 0.85)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          border: '1px solid #feb300',
          borderRadius: '12px',
          padding: '24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ fontSize: '11px', color: '#feb300', letterSpacing: '0.15em' }}>REQUIRED ACTION</div>
            <div style={{ fontSize: '18px', fontWeight: '600', color: '#dde3ea' }}>{action}</div>
          </div>
          <div style={{ background: '#feb300', color: '#432c00', width: '48px', height: '48px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '32px', fontWeight: 'bold' }}>{actionIcon}</span>
          </div>
        </div>

        {/* Auto-dismiss progress bar */}
        <div style={{ width: '100%', maxWidth: '400px', marginTop: '24px' }}>
          <div style={{ width: '100%', height: 3, background: 'rgba(254,179,0,0.2)', borderRadius: 2 }}>
            <div style={{
              height: '100%', width: `${progress}%`,
              background: 'linear-gradient(90deg, transparent, #feb300)',
              borderRadius: 2,
              transition: 'width 100ms linear',
              boxShadow: '0 0 8px #feb300',
            }} />
          </div>
          <div style={{ textAlign: 'center', fontSize: 10, color: 'rgba(186,201,204,0.4)', marginTop: 5, fontFamily: "'Inter', sans-serif", fontWeight: 600, letterSpacing: '0.05em' }}>
            AUTO-DISMISS IN {Math.ceil(progress / 100 * DISMISS_TIMEOUT / 1000)}s
          </div>
        </div>

        <button 
          onClick={onDismiss}
          id="ambulance-dismiss-btn"
          style={{ 
            marginTop: '16px', 
            background: 'transparent', 
            border: '1px solid #849396', 
            color: '#849396', 
            padding: '12px 32px', 
            borderRadius: '9999px', 
            fontSize: '14px', 
            cursor: 'pointer',
            fontFamily: 'inherit',
            fontWeight: '600',
            letterSpacing: '0.05em',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span style={{ fontFamily: 'Material Symbols Outlined, sans-serif', fontSize: 18 }}>check_circle</span>
          ACKNOWLEDGE
        </button>
      </div>
    );
  }

  return (
    <div
      style={{
        position:        'fixed',
        inset:           0,
        zIndex:          99999, /* Must beat Leaflet's highest layer (~800) */
        display:         'flex',
        flexDirection:   'column',
        animation:       'v2x-modal-in 250ms cubic-bezier(0.16,1,0.3,1) both',
        pointerEvents:   'all',
      }}
      role="alertdialog"
      aria-modal="true"
      aria-live="assertive"
      aria-label={config.title}
    >
      {/* Backdrop */}
      <div style={{
        position:        'absolute',
        inset:           0,
        background:      config.bg,
        backdropFilter:  'blur(20px) saturate(1.5)', // Increased blur for "full screen" impact
        WebkitBackdropFilter: 'blur(20px) saturate(1.5)',
        border:          `${config.variant === 'ambulance' ? '5px' : '3px'} solid ${config.border}`,
        boxShadow:       `0 0 80px ${config.glow}, inset 0 0 60px rgba(0,0,0,0.7)`,
        animation:       config.flash ? 'v2x-flash-border 0.4s ease infinite' : 'none', // Faster flash for ambulance
      }} />

      {/* Animated corner accents */}
      <CornerAccent pos="top-left"     color={config.border} />
      <CornerAccent pos="top-right"    color={config.border} />
      <CornerAccent pos="bottom-left"  color={config.border} />
      <CornerAccent pos="bottom-right" color={config.border} />

      {/* Content */}
      <div style={{
        position:        'relative',
        flex:            1,
        display:         'flex',
        flexDirection:   'column',
        alignItems:      'center',
        justifyContent:  'center',
        padding:         '32px 28px 16px',
        gap:             22,
        zIndex:          1,
      }}>
        {/* Alert type icon */}
        <div style={{
          width:          96,
          height:         96,
          borderRadius:   '50%',
          background:     `radial-gradient(circle, ${config.glow}, transparent 70%)`,
          border:         `2px solid ${config.border}`,
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'center',
          animation:      isCollision ? 'v2x-pulse 0.6s ease infinite' : 'v2x-pulse 2s ease infinite',
          boxShadow:      `0 0 30px ${config.glow}`,
        }}>
          <span style={{
            fontFamily: 'Material Symbols Outlined, sans-serif',
            fontSize:   52,
            color:      config.accent,
            lineHeight: 1,
            filter:     `drop-shadow(0 0 8px ${config.accent})`,
          }}>
            {config.icon}
          </span>
        </div>

        {/* Titles */}
        <div style={{ textAlign: 'center' }}>
          <div style={{
            fontFamily:    "'Space Grotesk', sans-serif",
            fontSize:      30,
            fontWeight:    700,
            lineHeight:    1.15,
            color:         '#fff',
            letterSpacing: '-0.02em',
            textShadow:    `0 0 20px ${config.glow}`,
          }}>
            {config.title}
          </div>
          <div style={{
            fontFamily:    "'Inter', sans-serif",
            fontSize:      11,
            fontWeight:    700,
            letterSpacing: '0.14em',
            color:         config.accent,
            marginTop:     6,
            textTransform: 'uppercase',
          }}>
            {config.subtitle}
          </div>
        </div>

        {/* Detail message */}
        {details && (
          <p style={{
            color:      'rgba(210,228,247,0.85)',
            fontSize:   15,
            lineHeight: 1.6,
            textAlign:  'center',
            fontFamily: "'Inter', sans-serif",
            maxWidth:   320,
          }}>
            {details}
          </p>
        )}

        {/* Metric tiles */}
        {(ttc != null || dist != null || sev) && (
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            {ttc  != null && <MetricTile label="TIME TO IMPACT" value={`${Math.round(ttc)}s`}     accent={config.accent} />}
            {dist != null && <MetricTile label="DISTANCE"       value={`${Math.round(dist)}m`}    accent={config.accent} />}
            {sev           && <MetricTile label="SEVERITY"       value={sev.toUpperCase()}          accent={config.accent} />}
          </div>
        )}

        {/* Vehicle ID */}
        {vid && (
          <div style={{
            fontFamily:    "'Space Grotesk', sans-serif",
            fontSize:      11,
            fontWeight:    700,
            letterSpacing: '0.1em',
            color:         'rgba(200,220,240,0.4)',
          }}>
            VEHICLE · {vid}
          </div>
        )}
      </div>

      {/* Bottom: progress + dismiss */}
      <div style={{
        position:       'relative',
        zIndex:         1,
        padding:        '12px 28px 36px',
        display:        'flex',
        flexDirection:  'column',
        gap:            10,
      }}>
        {/* Progress bar */}
        <div style={{ position: 'relative' }}>
          <div style={{
            width: '100%', height: 3,
            background: 'rgba(255,255,255,0.1)',
            borderRadius: 2,
          }}>
            <div style={{
              height: '100%', width: `${progress}%`,
              background: `linear-gradient(90deg, transparent, ${config.accent})`,
              borderRadius: 2,
              transition: 'width 100ms linear',
              boxShadow: `0 0 8px ${config.accent}`,
            }} />
          </div>
          <div style={{
            textAlign:     'center',
            fontSize:      10,
            color:         'rgba(200,220,240,0.4)',
            marginTop:     5,
            fontFamily:    "'Inter', sans-serif",
            fontWeight:    600,
            letterSpacing: '0.05em',
          }}>
            AUTO-DISMISS IN {Math.ceil(progress / 100 * DISMISS_TIMEOUT / 1000)}s
          </div>
        </div>

        {/* Dismiss button */}
        <button
          onClick={onDismiss}
          id="alert-dismiss-btn"
          aria-label="Acknowledge and dismiss alert"
          style={{
            width:           '100%',
            height:          54,
            borderRadius:    14,
            border:          `2px solid ${config.border}`,
            background:      'rgba(255,255,255,0.07)',
            color:           '#fff',
            fontFamily:      "'Inter', sans-serif",
            fontSize:        14,
            fontWeight:      700,
            letterSpacing:   '0.1em',
            textTransform:   'uppercase',
            cursor:          'pointer',
            display:         'flex',
            alignItems:      'center',
            justifyContent:  'center',
            gap:             10,
            backdropFilter:  'blur(4px)',
            boxShadow:       `0 0 20px ${config.glow}`,
            transition:      'background 150ms ease',
          }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.14)'}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.07)'}
        >
          <span style={{ fontFamily: 'Material Symbols Outlined, sans-serif', fontSize: 20 }}>
            check_circle
          </span>
          ACKNOWLEDGE
        </button>
      </div>
    </div>
  );
}

/* Decorative corner brackets */
function CornerAccent({ pos, color }) {
  const isTop    = pos.startsWith('top');
  const isLeft   = pos.endsWith('left');
  const size     = 24;
  return (
    <div style={{
      position:    'absolute',
      top:         isTop    ? 12 : undefined,
      bottom:      !isTop   ? 12 : undefined,
      left:        isLeft   ? 12 : undefined,
      right:       !isLeft  ? 12 : undefined,
      width:       size,
      height:      size,
      borderTop:   isTop    ? `2px solid ${color}` : 'none',
      borderBottom:!isTop   ? `2px solid ${color}` : 'none',
      borderLeft:  isLeft   ? `2px solid ${color}` : 'none',
      borderRight: !isLeft  ? `2px solid ${color}` : 'none',
      borderRadius: isTop && isLeft ? '4px 0 0 0' : isTop ? '0 4px 0 0' : isLeft ? '0 0 0 4px' : '0 0 4px 0',
      zIndex:      2,
      opacity:     0.7,
    }} />
  );
}

/* ── Main export — renders via portal to document.body ─────────────────────── */
export default function AlertModal() {
  const { state, actions } = useApp();
  const alert = state.activeAlert;

  if (!alert) return null;

  return ReactDOM.createPortal(
    <AlertModalContent alert={alert} state={state} onDismiss={actions.dismissAlert} />,
    document.body
  );
}
