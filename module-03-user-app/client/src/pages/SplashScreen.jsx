import React, { useEffect, useState } from 'react';

/**
 * SplashScreen — Matches Stitch "Splash Screen v3"
 * V2X Guardian cockpit boot sequence with scanning animation
 */
export default function SplashScreen({ onDone }) {
  const [phase, setPhase]       = useState(0); // 0=boot 1=scan 2=ready
  const [progress, setProgress] = useState(0);

  // Boot sequence
  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 600);
    const t2 = setTimeout(() => setPhase(2), 2200);
    const t3 = setTimeout(() => onDone?.(), 3000);

    // Progress bar
    const interval = setInterval(() => {
      setProgress(p => {
        if (p >= 100) { clearInterval(interval); return 100; }
        return p + 4;
      });
    }, 90);

    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearInterval(interval); };
  }, []); // eslint-disable-line

  const BOOT_LINES = [
    'Initializing V2X core…',
    'MQTT bridge connecting…',
    'Risk engine ready…',
    'GPS subsystem online…',
    'System ready ✓',
  ];

  return (
    <div style={styles.screen} aria-label="V2X Guardian loading">
      {/* Background grid */}
      <div style={styles.grid} aria-hidden="true" />

      {/* Scanning beam */}
      {phase >= 1 && (
        <div style={styles.scanBeam} aria-hidden="true" />
      )}

      {/* Logo area */}
      <div style={styles.logoArea}>
        {/* Outer pulsing ring */}
        <div style={{ position: 'relative', width: 130, height: 130 }}>
          <div style={styles.pulseRing} aria-hidden="true" />
          <div style={styles.pulseRing2} aria-hidden="true" />

          {/* Shield circle */}
          <div style={styles.shieldCircle}>
            <span style={{
              fontFamily: 'Material Symbols Outlined',
              fontSize:   56,
              color:      'var(--primary)',
              filter:     'drop-shadow(0 0 12px var(--primary))',
            }}>
              shield
            </span>
          </div>
        </div>

        {/* Brand name */}
        <div style={styles.brandBlock}>
          <div style={styles.brandName}>V2X GUARDIAN</div>
          <div style={styles.brandSub}>Vehicle-to-Everything Safety System</div>
        </div>

        {/* Version pill */}
        <div style={styles.versionPill}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: phase >= 2 ? 'var(--secondary)' : 'var(--alert-warning)' }} />
          v2.0.0 · {phase >= 2 ? 'READY' : 'INITIALIZING'}
        </div>
      </div>

      {/* Boot log */}
      <div style={styles.bootLog}>
        {BOOT_LINES.slice(0, Math.min(Math.ceil(progress / 20), BOOT_LINES.length)).map((line, i) => (
          <div key={i} style={{ ...styles.bootLine, animationDelay: `${i * 60}ms` }}>
            <span style={{ color: 'var(--primary)', fontSize: 10 }}>›</span>
            {line}
          </div>
        ))}
      </div>

      {/* Progress bar */}
      <div style={styles.progressArea}>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${progress}%` }} />
        </div>
        <div style={styles.progressLabel}>{progress}%</div>
      </div>
    </div>
  );
}

const styles = {
  screen: {
    position:       'fixed',
    inset:          0,
    background:     'var(--surface)',
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    justifyContent: 'center',
    gap:            32,
    zIndex:         999,
    overflow:       'hidden',
  },
  grid: {
    position:        'absolute',
    inset:           0,
    backgroundImage: `
      linear-gradient(rgba(0,212,232,0.04) 1px, transparent 1px),
      linear-gradient(90deg, rgba(0,212,232,0.04) 1px, transparent 1px)
    `,
    backgroundSize: '40px 40px',
    pointerEvents:  'none',
  },
  scanBeam: {
    position:    'absolute',
    top:         0,
    left:        '-100%',
    width:       '100%',
    height:      '2px',
    background:  'linear-gradient(90deg, transparent, var(--primary), transparent)',
    animation:   'hud-scan 1.5s ease forwards',
    pointerEvents: 'none',
  },
  logoArea: {
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    gap:            20,
    position:       'relative',
    zIndex:         1,
  },
  pulseRing: {
    position:     'absolute',
    inset:        0,
    borderRadius: '50%',
    border:       '2px solid var(--primary)',
    animation:    'pulse-ring 2s ease infinite',
    opacity:      0.6,
  },
  pulseRing2: {
    position:     'absolute',
    inset:        0,
    borderRadius: '50%',
    border:       '1px solid var(--primary)',
    animation:    'pulse-ring 2s ease infinite 0.7s',
    opacity:      0.3,
  },
  shieldCircle: {
    width:          130,
    height:         130,
    borderRadius:   '50%',
    background:     'var(--surface-container)',
    border:         '2px solid var(--outline-variant)',
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
    position:       'relative',
    zIndex:         1,
    boxShadow:      '0 0 40px rgba(0,212,232,0.12), inset 0 0 20px rgba(0,212,232,0.05)',
  },
  brandBlock: {
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    gap:            6,
  },
  brandName: {
    fontFamily:    'var(--font-display)',
    fontSize:      'clamp(24px, 7vw, 32px)',
    fontWeight:    700,
    color:         'var(--on-surface)',
    letterSpacing: '0.06em',
    textShadow:    '0 0 20px rgba(0,212,232,0.3)',
  },
  brandSub: {
    fontFamily:    'var(--font-body)',
    fontSize:      13,
    fontWeight:    500,
    color:         'var(--on-surface-variant)',
    letterSpacing: '0.02em',
  },
  versionPill: {
    display:        'inline-flex',
    alignItems:     'center',
    gap:            6,
    padding:        '5px 14px',
    borderRadius:   999,
    background:     'var(--surface-container)',
    border:         '1px solid var(--outline-variant)',
    fontFamily:     'var(--font-display)',
    fontSize:       11,
    fontWeight:     700,
    color:          'var(--on-surface-variant)',
    letterSpacing:  '0.08em',
  },
  bootLog: {
    display:        'flex',
    flexDirection:  'column',
    gap:            4,
    fontFamily:     'var(--font-display)',
    fontSize:       11,
    color:          'var(--on-surface-variant)',
    minHeight:      90,
    width:          '90%',
    maxWidth:       320,
    position:       'relative',
    zIndex:         1,
  },
  bootLine: {
    display:         'flex',
    alignItems:      'center',
    gap:             8,
    animation:       'fade-in 200ms ease both',
    letterSpacing:   '0.02em',
  },
  progressArea: {
    display:        'flex',
    flexDirection:  'column',
    alignItems:     'center',
    gap:            8,
    width:          '90%',
    maxWidth:       320,
    position:       'relative',
    zIndex:         1,
  },
  progressTrack: {
    width:       '100%',
    height:      3,
    background:  'var(--surface-container-highest)',
    borderRadius: 2,
    overflow:    'hidden',
  },
  progressFill: {
    height:      '100%',
    background:  'linear-gradient(90deg, var(--primary-dim), var(--primary))',
    borderRadius: 2,
    transition:  'width 90ms linear',
    boxShadow:   '0 0 8px var(--primary)',
  },
  progressLabel: {
    fontFamily:    'var(--font-display)',
    fontSize:      11,
    fontWeight:    700,
    color:         'var(--outline)',
    letterSpacing: '0.05em',
  },
};
