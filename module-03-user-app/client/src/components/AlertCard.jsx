import React from 'react';
import { alertIcon, alertTypeLabel, alertBadgeClass, formatRelativeTime } from '../utils/formatters.js';

/**
 * AlertCard — Individual alert entry for history list
 * Matches Stitch "Alert History" and "Alert History - All" screens
 */
export default function AlertCard({ alert, compact = false }) {
  const t = (alert?.type || alert?.alert_type || '').toLowerCase();
  const isCollision  = t.includes('collision');
  const isAmbulance  = t.includes('ambulance') || t.includes('emergency');
  const isLane       = t.includes('lane') || t.includes('merge');
  const isAggressive = t.includes('aggressive');

  const accentColor = isCollision
    ? 'var(--alert-critical)'
    : (isAmbulance || isLane || isAggressive)
    ? 'var(--alert-warning)'
    : 'var(--primary)';

  const iconBg = isCollision
    ? 'rgba(192,57,43,0.15)'
    : (isAmbulance || isLane || isAggressive)
    ? 'rgba(255,140,0,0.12)'
    : 'rgba(0,212,232,0.1)';

  const icon      = alertIcon(alert);
  const typeLabel = alertTypeLabel(alert);
  const badgeCls  = alertBadgeClass(alert);
  const time      = formatRelativeTime(alert?.timestamp || alert?._receivedAt
    ? new Date(alert._receivedAt || alert.timestamp).toISOString()
    : null);

  const vehicleId  = alert?.target_vehicle_id || alert?.vehicle_id || '—';
  const details    = alert?.details || alert?.message || '';
  const severity   = alert?.severity || '';
  const ttc        = alert?.ttc_seconds ?? alert?.ttc ?? alert?.meta?.ttc_s;
  const dist       = alert?.distance_m  ?? alert?.distance ?? alert?.source_vehicle_distance_m ?? alert?.meta?.min_dist_m;
  const risk       = alert?.risk_score ?? alert?.meta?.risk_score;
  const closing    = alert?.meta?.closing_mps;
  const tier       = alert?.tier;

  if (compact) {
    return (
      <div style={{ ...styles.cardCompact, borderLeftColor: accentColor }}>
        <div style={{ ...styles.iconBox, background: iconBg }}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 18, color: accentColor }}>
            {icon}
          </span>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={styles.typeLabel}>{typeLabel}</div>
          <div style={styles.vehicleLabel}>{vehicleId}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
          <span className={`badge ${badgeCls}`}>{severity || 'ALERT'}</span>
          <span style={styles.timeLabel}>{time}</span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...styles.card, borderLeftColor: accentColor }}>
      {/* Top row */}
      <div style={styles.topRow}>
        <div style={{ ...styles.iconBox, background: iconBg, width: 44, height: 44 }}>
          <span style={{ fontFamily: 'Material Symbols Outlined', fontSize: 22, color: accentColor }}>
            {icon}
          </span>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...styles.typeLabel, fontSize: 15 }}>{typeLabel}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <span className={`badge ${badgeCls}`}>{severity || 'ALERT'}</span>
            {tier && (
              <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--outline)', border: '1px solid var(--outline-variant)', borderRadius: 4, padding: '2px 4px' }}>
                T{tier}
              </span>
            )}
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 11, color: 'var(--outline)' }}>
              {vehicleId}
            </span>
          </div>
        </div>
        <span style={styles.timeLabel}>{time}</span>
      </div>

      {/* Detail message */}
      {details && (
        <p style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--on-surface-variant)', lineHeight: 1.5 }}>
          {details}
        </p>
      )}

      {/* Metrics */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {ttc != null && (
          <div style={styles.metric}>
            <span className="icon" style={{ fontSize: 12, color: accentColor }}>timer</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: accentColor }}>
              {Math.round(ttc)}s
            </span>
            <span style={{ color: 'var(--outline)', fontSize: 10 }}>TTC</span>
          </div>
        )}
        {dist != null && (
          <div style={styles.metric}>
            <span className="icon" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>straight</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'var(--on-surface)' }}>
              {Math.round(dist)}m
            </span>
            <span style={{ color: 'var(--outline)', fontSize: 10 }}>DIST</span>
          </div>
        )}
        {risk != null && (
          <div style={styles.metric}>
            <span className="icon" style={{ fontSize: 12, color: risk > 0.8 ? 'var(--alert-critical)' : 'var(--alert-warning)' }}>policy</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'var(--on-surface)' }}>
              {risk.toFixed(2)}
            </span>
            <span style={{ color: 'var(--outline)', fontSize: 10 }}>RISK</span>
          </div>
        )}
        {closing != null && (
          <div style={styles.metric}>
            <span className="icon" style={{ fontSize: 12, color: 'var(--primary)' }}>speed</span>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, color: 'var(--on-surface)' }}>
              {Math.round(closing * 3.6)}km/h
            </span>
            <span style={{ color: 'var(--outline)', fontSize: 10 }}>CLOSING</span>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  card: {
    background:    'var(--surface-container)',
    borderRadius:  12,
    border:        '1px solid var(--outline-variant)',
    borderLeft:    '3px solid',
    padding:       '14px 14px 12px',
    display:       'flex',
    flexDirection: 'column',
    gap:           10,
    animation:     'fade-in 200ms ease both',
  },
  cardCompact: {
    background:  'var(--surface-container)',
    borderRadius: 10,
    border:      '1px solid var(--outline-variant)',
    borderLeft:  '3px solid',
    padding:     '10px 12px',
    display:     'flex',
    alignItems:  'center',
    gap:         10,
  },
  topRow: {
    display:    'flex',
    alignItems: 'flex-start',
    gap:        12,
  },
  iconBox: {
    width:          38,
    height:         38,
    borderRadius:   10,
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
    flexShrink:     0,
  },
  typeLabel: {
    fontFamily:    'var(--font-display)',
    fontSize:      14,
    fontWeight:    700,
    color:         'var(--on-surface)',
    letterSpacing: '0.01em',
  },
  vehicleLabel: {
    fontFamily:    'var(--font-display)',
    fontSize:      11,
    color:         'var(--outline)',
    marginTop:     2,
  },
  timeLabel: {
    fontFamily:    'var(--font-body)',
    fontSize:      11,
    color:         'var(--outline)',
    whiteSpace:    'nowrap',
    flexShrink:    0,
  },
  metric: {
    display:    'flex',
    alignItems: 'center',
    gap:        4,
    fontSize:   12,
  },
};
