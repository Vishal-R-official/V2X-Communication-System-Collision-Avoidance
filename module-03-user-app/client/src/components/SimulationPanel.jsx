import React, { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';

const SCENARIOS = [
  {
    id:          'head-on',
    name:        'Head-On Collision',
    icon:        'warning',
    description: 'Two vehicles approaching head-on at 80 km/h each. TTC ≈ 15s.',
    duration:    16,
    vehicles:    'VH_SIM_A ↔ VH_SIM_B',
    alertType:   'collision_warning',
    color:       'var(--alert-critical)',
  },
  {
    id:          'intersection',
    name:        'T-Intersection',
    icon:        'traffic',
    description: 'Two vehicles converge at 90° on same intersection at 60 km/h.',
    duration:    15,
    vehicles:    'VH_NORTH ↕ VH_EAST',
    alertType:   'collision_warning',
    color:       'var(--alert-warning)',
  },
  {
    id:          'lane-merge',
    name:        'Dangerous Lane Merge',
    icon:        'merge_type',
    description: 'Highway vehicle + ramp vehicle merging into same lane at 100 km/h.',
    duration:    12,
    vehicles:    'VH_HWY ↔ VH_MERGE',
    alertType:   'lane_change_warning',
    color:       'var(--primary)',
  },
  {
    id:          'ambulance',
    name:        'Ambulance Approach',
    icon:        'emergency',
    description: 'Emergency vehicle approaching from behind at 120 km/h. Triggers a full-screen critical ambulance alert.',
    duration:    15,
    vehicles:    'VH_USER ↔ VH_AMB',
    alertType:   'ambulance_approaching',
    color:       '#FEB300',
    isCritical:  true,
  },
  {
    id:          'ambulance-emergency',
    name:        'Ambulance Emergency',
    icon:        'emergency_share',
    description: 'High-speed ambulance crossing an intersection in your path. Triggers a full-screen critical ambulance alert.',
    duration:    12,
    vehicles:    'VH_USER ↕ VH_AMB_EMG',
    alertType:   'ambulance_approaching',
    color:       '#FEB300',
    isCritical:  true,
  },
];

export default function SimulationPanel() {
  const { state, actions } = useApp();
  const sim     = state.simulation;
  const [loading, setLoading]   = useState(null); // scenario id being launched
  const [feedback, setFeedback] = useState(null); // { ok, message }

  const handleRun = async (scenarioId) => {
    setLoading(scenarioId);
    setFeedback(null);
    const result = await actions.runSimulation(scenarioId);
    setLoading(null);
    setFeedback(result);
    if (result.ok) {
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleStop = async () => {
    await actions.stopSimulation();
    setFeedback({ ok: true, message: 'Simulation stopped.' });
    setTimeout(() => setFeedback(null), 2000);
  };

  const elapsed = sim.startedAt
    ? Math.floor((Date.now() - sim.startedAt) / 1000)
    : 0;

  return (
    <div style={styles.panel}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <span className="icon icon-cyan" style={{ fontSize: 18 }}>play_circle</span>
          <span style={styles.title}>SIMULATION SCENARIOS</span>
        </div>
        {sim.running && (
          <button
            onClick={handleStop}
            style={styles.stopBtn}
            id="sim-stop-btn"
            aria-label="Stop simulation"
          >
            <span className="icon" style={{ fontSize: 14 }}>stop_circle</span>
            STOP
          </button>
        )}
      </div>

      {/* Running status bar */}
      {sim.running && (
        <div style={styles.runningBar}>
          <span style={styles.runningDot} />
          <span style={styles.runningText}>
            RUNNING: {SCENARIOS.find(s => s.id === sim.scenario)?.name || sim.scenario}
          </span>
          <span style={styles.elapsedText}>{sim.elapsed ?? elapsed}s</span>
        </div>
      )}

      {/* Feedback message */}
      {feedback && (
        <div style={{
          ...styles.feedback,
          background: feedback.ok
            ? 'rgba(39,174,96,0.12)'
            : 'rgba(192,57,43,0.12)',
          borderColor: feedback.ok ? 'rgba(97,222,138,0.3)' : 'rgba(255,180,171,0.3)',
          color: feedback.ok ? 'var(--secondary)' : 'var(--error)',
        }}>
          <span className="icon" style={{ fontSize: 14 }}>{feedback.ok ? 'check_circle' : 'error'}</span>
          {feedback.message}
        </div>
      )}

      {/* Scenario cards */}
      <div style={styles.cards}>
        {SCENARIOS.map((s) => {
          const isRunning  = sim.running && sim.scenario === s.id;
          const isLoading  = loading === s.id;
          const isDisabled = (sim.running && !isRunning) || !!loading;

          return (
            <div
              key={s.id}
              style={{
                ...styles.card,
                borderColor: isRunning ? s.color : 'var(--outline-variant)',
                background:  isRunning
                  ? `linear-gradient(135deg, rgba(4,21,34,0.9), rgba(4,21,34,0.7))`
                  : 'var(--surface-container)',
              }}
            >
              {/* Card header */}
              <div style={styles.cardHeader}>
                <span
                  className="icon"
                  style={{ fontSize: 22, color: isRunning ? s.color : 'var(--on-surface-variant)' }}
                >
                  {s.icon}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontFamily:    'var(--font-display)',
                    fontSize:      13,
                    fontWeight:    700,
                    color:         isRunning ? s.color : 'var(--on-surface)',
                    letterSpacing: '0.02em',
                  }}>
                    {s.name}
                  </div>
                  <div style={styles.vehicleTag}>
                    {s.vehicles}
                  </div>
                </div>

                {/* Run / Running button */}
                <button
                  onClick={() => handleRun(s.id)}
                  disabled={isDisabled || isRunning}
                  style={{
                    ...styles.runBtn,
                    background:  isRunning ? 'transparent' : 'var(--primary-container)',
                    color:       isRunning ? s.color : 'var(--on-primary)',
                    border:      isRunning ? `1.5px solid ${s.color}` : 'none',
                    opacity:     isDisabled && !isRunning ? 0.4 : 1,
                    cursor:      isDisabled && !isRunning ? 'not-allowed' : 'pointer',
                  }}
                  id={`sim-run-${s.id}`}
                  aria-label={`Run ${s.name} scenario`}
                >
                  {isLoading ? (
                    <span className="icon" style={{ fontSize: 14, animation: 'spin 1s linear infinite' }}>
                      autorenew
                    </span>
                  ) : isRunning ? (
                    <>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: s.color, animation: 'pulse 1s infinite' }} />
                      LIVE
                    </>
                  ) : (
                    <>
                      <span className="icon" style={{ fontSize: 14 }}>play_arrow</span>
                      RUN
                    </>
                  )}
                </button>
              </div>

              {/* Description */}
              <p style={styles.cardDesc}>{s.description}</p>

              {/* Critical alert badge for ambulance scenarios */}
              {s.isCritical && (
                <div style={{
                  display:     'inline-flex',
                  alignItems:  'center',
                  gap:          4,
                  padding:     '3px 8px',
                  borderRadius: 4,
                  background:  'rgba(254,179,0,0.12)',
                  border:      '1px solid rgba(254,179,0,0.4)',
                  color:       '#FEB300',
                  fontSize:    10,
                  fontWeight:  700,
                  fontFamily:  'var(--font-body)',
                  letterSpacing: '0.06em',
                  alignSelf:   'flex-start',
                }}>
                  <span className="icon" style={{ fontSize: 12 }}>fullscreen</span>
                  FULL-SCREEN CRITICAL ALERT
                </div>
              )}

              {/* Meta row */}
              <div style={styles.metaRow}>
                <span style={styles.metaChip}>
                  <span className="icon" style={{ fontSize: 11 }}>timer</span>
                  {s.duration}s
                </span>
                <span style={{ ...styles.metaChip, color: s.color, borderColor: `${s.color}40` }}>
                  <span className="icon" style={{ fontSize: 11 }}>notifications_active</span>
                  {s.alertType.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Help text */}
      <p style={styles.hint}>
        Scenarios run the simulator backend. Watch the map for live vehicle movement and alert pop-ups.
      </p>
    </div>
  );
}

const styles = {
  panel: {
    display:       'flex',
    flexDirection: 'column',
    gap:           10,
    padding:       '16px 0',
  },
  header: {
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'space-between',
    marginBottom:   4,
  },
  headerLeft: {
    display:    'flex',
    alignItems: 'center',
    gap:        6,
  },
  title: {
    fontFamily:    'var(--font-body)',
    fontSize:      11,
    fontWeight:    700,
    letterSpacing: '0.1em',
    color:         'var(--primary)',
    textTransform: 'uppercase',
  },
  stopBtn: {
    display:       'flex',
    alignItems:    'center',
    gap:           4,
    padding:       '4px 10px',
    borderRadius:  6,
    border:        '1.5px solid var(--alert-critical)',
    background:    'rgba(192,57,43,0.15)',
    color:         '#ff6b6b',
    fontFamily:    'var(--font-body)',
    fontSize:      10,
    fontWeight:    700,
    letterSpacing: '0.05em',
    cursor:        'pointer',
  },
  runningBar: {
    display:        'flex',
    alignItems:     'center',
    gap:            8,
    padding:        '8px 12px',
    borderRadius:   8,
    background:     'rgba(39,174,96,0.1)',
    border:         '1px solid rgba(97,222,138,0.2)',
  },
  runningDot: {
    width:       8,
    height:      8,
    borderRadius:'50%',
    background:  'var(--secondary)',
    animation:   'pulse 1s infinite',
    flexShrink:  0,
  },
  runningText: {
    flex:          1,
    fontFamily:    'var(--font-display)',
    fontSize:      11,
    fontWeight:    700,
    color:         'var(--secondary)',
    letterSpacing: '0.05em',
  },
  elapsedText: {
    fontFamily:    'var(--font-display)',
    fontSize:      11,
    color:         'var(--secondary)',
    fontWeight:    600,
  },
  feedback: {
    display:       'flex',
    alignItems:    'center',
    gap:           6,
    padding:       '8px 12px',
    borderRadius:  8,
    border:        '1px solid',
    fontSize:      12,
    fontWeight:    600,
    fontFamily:    'var(--font-body)',
  },
  cards: {
    display:       'flex',
    flexDirection: 'column',
    gap:           8,
  },
  card: {
    background:   'var(--surface-container)',
    borderRadius: 12,
    border:       '1px solid var(--outline-variant)',
    padding:      '12px 14px',
    display:      'flex',
    flexDirection:'column',
    gap:          8,
    transition:   'border-color 300ms ease',
  },
  cardHeader: {
    display:    'flex',
    alignItems: 'center',
    gap:        10,
  },
  vehicleTag: {
    fontFamily:    'var(--font-display)',
    fontSize:      10,
    color:         'var(--outline)',
    marginTop:     2,
    letterSpacing: '0.03em',
  },
  runBtn: {
    display:       'flex',
    alignItems:    'center',
    gap:           4,
    flexShrink:    0,
    padding:       '0 12px',
    height:        32,
    borderRadius:  8,
    fontFamily:    'var(--font-body)',
    fontSize:      10,
    fontWeight:    700,
    letterSpacing: '0.06em',
    transition:    'all 200ms ease',
    whiteSpace:    'nowrap',
  },
  cardDesc: {
    fontFamily:  'var(--font-body)',
    fontSize:    12,
    color:       'var(--on-surface-variant)',
    lineHeight:  1.5,
  },
  metaRow: {
    display:     'flex',
    gap:         6,
    flexWrap:    'wrap',
  },
  metaChip: {
    display:       'inline-flex',
    alignItems:    'center',
    gap:           4,
    padding:       '2px 8px',
    borderRadius:  999,
    background:    'var(--surface-container-high)',
    border:        '1px solid var(--outline-variant)',
    color:         'var(--on-surface-variant)',
    fontSize:      10,
    fontWeight:    600,
    fontFamily:    'var(--font-body)',
    letterSpacing: '0.03em',
  },
  hint: {
    fontFamily:  'var(--font-body)',
    fontSize:    11,
    color:       'var(--outline)',
    textAlign:   'center',
    lineHeight:  1.5,
    paddingTop:  4,
  },
};
