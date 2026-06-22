import React from 'react';
import { useApp } from '../context/AppContext.jsx';
import { formatDistance, formatDuration, formatDate, formatTime } from '../utils/formatters.js';

/**
 * DrivingLogsPage — Matches Stitch "Driving Logs" screen
 * Lists historical driving sessions with stats
 */
export default function DrivingLogsPage() {
  const { state, actions } = useApp();
  const { sessions, session } = state;

  // Aggregate stats across all sessions
  const totalDistance = sessions.reduce((s, x) => s + (x.distance || 0), 0);
  const totalDuration = sessions.reduce((s, x) => s + (x.duration || 0), 0);
  const totalAlerts   = sessions.reduce((s, x) => s + (x.alertCount || 0), 0);
  const avgSpeed      = sessions.length > 0
    ? sessions.reduce((s, x) => s + (x.maxSpeed || 0), 0) / sessions.length
    : 0;

  return (
    <div style={styles.page}>
      {/* Header */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Driving Logs</h1>
          <p style={styles.subtitle}>{sessions.length} sessions recorded</p>
        </div>
        <div style={styles.headerIcon}>
          <span className="icon icon-cyan" style={{ fontSize: 22 }}>route</span>
        </div>
      </div>

      {/* Active session card */}
      {session && (
        <div style={styles.activeCard}>
          <div style={styles.activeDot} />
          <div style={{ flex: 1 }}>
            <div style={styles.activeTitle}>SESSION IN PROGRESS</div>
            <div style={styles.activeSub}>
              Started {formatTime(new Date(session.startTime).toISOString())}
            </div>
          </div>
          <button
            onClick={actions.endSession}
            style={styles.endBtn}
            id="end-session-btn"
            aria-label="End driving session"
          >
            <span className="icon" style={{ fontSize: 14 }}>stop</span>
            END
          </button>
        </div>
      )}

      {/* Summary stats */}
      <div style={styles.statsGrid}>
        <StatBox icon="straighten"    label="Total Distance" value={formatDistance(totalDistance)} />
        <StatBox icon="timer"         label="Total Drive Time" value={formatDuration(totalDuration)} />
        <StatBox icon="speed"         label="Avg Max Speed" value={`${Math.round(avgSpeed)} km/h`} />
        <StatBox icon="notifications" label="Alerts Logged" value={totalAlerts} />
      </div>

      {/* Sessions list */}
      <div style={styles.sectionLabel} className="section-label">
        TRIP HISTORY
      </div>

      {sessions.length === 0 ? (
        <div className="empty-state">
          <span className="icon">route</span>
          <p>No driving sessions recorded yet</p>
          <p style={{ fontSize: 12, opacity: 0.6 }}>
            Sessions are recorded automatically when you start driving
          </p>
        </div>
      ) : (
        <div style={styles.sessionList}>
          {sessions.map((sess, i) => (
            <SessionCard key={sess.id || i} session={sess} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

function StatBox({ icon, label, value }) {
  return (
    <div style={styles.statBox}>
      <span className="icon" style={{ fontSize: 20, color: 'var(--primary)' }}>{icon}</span>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, color: 'var(--on-surface)', lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ fontFamily: 'var(--font-body)', fontSize: 10, color: 'var(--outline)', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        {label}
      </div>
    </div>
  );
}

function SessionCard({ session, index }) {
  const startTime = new Date(session.startTime);
  const date      = formatDate(startTime.toISOString());
  const time      = formatTime(startTime.toISOString());
  const duration  = formatDuration(session.duration || 0);
  const distance  = formatDistance(session.distance || 0);
  const maxSpeed  = Math.round(session.maxSpeed || 0);
  const alerts    = session.alertCount || 0;

  return (
    <div style={styles.sessionCard}>
      {/* Left: index + date */}
      <div style={styles.sessionIndex}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: 'var(--primary)' }}>
          #{index + 1}
        </div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 10, color: 'var(--outline)' }}>
          TRIP
        </div>
      </div>

      {/* Center: details */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, color: 'var(--on-surface)' }}>
          {date}
        </div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
          {time} · {duration}
        </div>

        {/* Metrics */}
        <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
          <Metric icon="straighten" value={distance}           label="dist" />
          <Metric icon="speed"      value={`${maxSpeed} km/h`} label="max speed" />
          {alerts > 0 && (
            <Metric icon="warning"  value={alerts}             label="alerts" color="var(--alert-warning)" />
          )}
        </div>
      </div>

      {/* Right: quality indicator */}
      <div style={styles.qualityBadge(alerts)}>
        <span className="icon" style={{ fontSize: 18 }}>
          {alerts === 0 ? 'check_circle' : alerts < 3 ? 'warning' : 'dangerous'}
        </span>
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.05em', marginTop: 2 }}>
          {alerts === 0 ? 'SAFE' : alerts < 3 ? 'CAUTION' : 'DANGER'}
        </span>
      </div>
    </div>
  );
}

function Metric({ icon, value, label, color }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span className="icon" style={{ fontSize: 12, color: color || 'var(--outline)' }}>{icon}</span>
      <span style={{ fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 600, color: color || 'var(--on-surface-variant)' }}>
        {value}
      </span>
    </div>
  );
}

const styles = {
  page: {
    display:       'flex',
    flexDirection: 'column',
    padding:       '0 20px 80px',
    gap:           16,
    minHeight:     '100%',
  },
  header: {
    display:        'flex',
    alignItems:     'flex-start',
    justifyContent: 'space-between',
    paddingTop:     20,
  },
  title: {
    fontFamily: 'var(--font-display)',
    fontSize:   24,
    fontWeight: 700,
    color:      'var(--on-surface)',
    margin:     0,
  },
  subtitle: {
    fontFamily: 'var(--font-body)',
    fontSize:   13,
    color:      'var(--on-surface-variant)',
    marginTop:  3,
  },
  headerIcon: {
    width:          44,
    height:         44,
    borderRadius:   12,
    background:     'var(--surface-container)',
    border:         '1px solid var(--outline-variant)',
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
  },
  activeCard: {
    display:     'flex',
    alignItems:  'center',
    gap:         12,
    padding:     '14px 16px',
    borderRadius: 12,
    background:  'rgba(39,174,96,0.1)',
    border:      '1.5px solid rgba(97,222,138,0.3)',
  },
  activeDot: {
    width:       10,
    height:      10,
    borderRadius:'50%',
    background:  'var(--secondary)',
    animation:   'pulse 1s infinite',
    flexShrink:  0,
  },
  activeTitle: {
    fontFamily:    'var(--font-display)',
    fontSize:      13,
    fontWeight:    700,
    color:         'var(--secondary)',
    letterSpacing: '0.05em',
  },
  activeSub: {
    fontFamily: 'var(--font-body)',
    fontSize:   12,
    color:      'var(--on-surface-variant)',
    marginTop:  2,
  },
  endBtn: {
    display:    'flex',
    alignItems: 'center',
    gap:        4,
    padding:    '0 14px',
    height:     36,
    borderRadius: 8,
    border:     '1.5px solid var(--alert-critical)',
    background: 'rgba(192,57,43,0.12)',
    color:      '#ff6b6b',
    fontFamily: 'var(--font-body)',
    fontSize:   11,
    fontWeight: 700,
    cursor:     'pointer',
    letterSpacing:'0.05em',
  },
  statsGrid: {
    display:             'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap:                 10,
  },
  statBox: {
    display:       'flex',
    flexDirection: 'column',
    gap:           6,
    padding:       '14px 16px',
    borderRadius:  12,
    background:    'var(--surface-container)',
    border:        '1px solid var(--outline-variant)',
  },
  sectionLabel: {
    marginBottom: -4,
  },
  sessionList: {
    display:       'flex',
    flexDirection: 'column',
    gap:           10,
  },
  sessionCard: {
    display:     'flex',
    alignItems:  'center',
    gap:         14,
    padding:     '14px 16px',
    borderRadius: 12,
    background:  'var(--surface-container)',
    border:      '1px solid var(--outline-variant)',
    animation:   'fade-in 200ms ease both',
  },
  sessionIndex: {
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    minWidth:       40,
    padding:        '8px 0',
    borderRight:    '1px solid var(--outline-variant)',
    paddingRight:   14,
    marginRight:    0,
  },
  qualityBadge: (alerts) => ({
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    color:          alerts === 0
      ? 'var(--secondary)'
      : alerts < 3
      ? 'var(--alert-warning)'
      : 'var(--alert-critical)',
    gap:            2,
    fontSize:       9,
    fontFamily:     'var(--font-body)',
    fontWeight:     700,
    letterSpacing:  '0.05em',
    minWidth:       46,
  }),
};
