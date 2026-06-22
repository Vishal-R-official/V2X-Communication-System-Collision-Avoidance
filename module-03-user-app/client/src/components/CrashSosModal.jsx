import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';

export default function CrashSosModal() {
  const { state, actions } = useApp();
  const [timeLeft, setTimeLeft] = useState(15);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (state.crash.detected && !state.crash.cancelled && !sent) {
      setTimeLeft(state.crash.countdown || 15);
      const timer = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            executeSOS();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      
      // Play siren
      const audio = new Audio('/siren.mp3'); // Mock audio path
      audio.loop = true;
      audio.play().catch(() => {}); // ignore autoplay restrictions

      return () => {
        clearInterval(timer);
        audio.pause();
      };
    }
  }, [state.crash.detected, state.crash.cancelled, sent]);

  const executeSOS = () => {
    setSent(true);
    // In a real app, we would hit a Twilio API or system SMS intent here
    console.warn('🚨 SOS FIRED! Snapshots and location sent to emergency contacts.');
    
    // Save snapshot to local storage for PRD-05 requirement
    const snapshot = {
      crashData: state.crash,
      telemetryHistory: state.telemetryHistory,
      contacts: state.settings.emergencyContacts,
      timestamp: new Date().toISOString()
    };
    
    try {
      const existing = JSON.parse(localStorage.getItem('v2x_crash_snapshots') || '[]');
      existing.push(snapshot);
      localStorage.setItem('v2x_crash_snapshots', JSON.stringify(existing));
    } catch (e) {
      console.error('Failed to save snapshot', e);
    }
  };

  const handleCancel = () => {
    actions.cancelCrash();
  };

  if (!state.crash.detected || state.crash.cancelled) return null;

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        {!sent ? (
          <>
            <div style={styles.warningIcon}>
              <span className="icon" style={{ fontSize: 72 }}>warning</span>
            </div>
            <h1 style={styles.title}>CRASH DETECTED</h1>
            <p style={styles.subtitle}>
              Impact detected at {state.crash.speedAtImpact?.toFixed(0)} km/h ({state.crash.gForce}G)
            </p>
            <div style={styles.countdownBox}>
              <span style={styles.countdownNumber}>{timeLeft}</span>
              <span style={styles.countdownLabel}>SECONDS TO SOS</span>
            </div>
            <p style={styles.info}>
              Emergency contacts and emergency services will be notified automatically with your location.
            </p>
            <button style={styles.cancelBtn} onClick={handleCancel}>
              I'M OKAY — CANCEL
            </button>
          </>
        ) : (
          <>
            <div style={styles.warningIconSent}>
              <span className="icon" style={{ fontSize: 72 }}>check_circle</span>
            </div>
            <h1 style={styles.title}>SOS SENT</h1>
            <p style={styles.info}>
              Your emergency contacts have been notified with your last known location and telemetry snapshot.
            </p>
            <button style={styles.cancelBtn} onClick={() => actions.cancelCrash()}>
              DISMISS
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: 'fixed',
    top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(255, 0, 0, 0.25)',
    backdropFilter: 'blur(16px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10000,
    animation: 'pulse-bg 1s infinite alternate',
    padding: 24,
  },
  modal: {
    background: 'var(--surface)',
    border: '2px solid #ff4444',
    borderRadius: 32,
    padding: 40,
    maxWidth: 500,
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    boxShadow: '0 32px 64px rgba(255,0,0,0.4)',
  },
  warningIcon: {
    color: '#ff4444',
    animation: 'shake 0.5s infinite',
    marginBottom: 16,
  },
  warningIconSent: {
    color: 'var(--primary)',
    marginBottom: 16,
  },
  title: {
    fontFamily: 'var(--font-display)',
    fontSize: 32,
    fontWeight: 800,
    color: '#ff4444',
    margin: '0 0 8px 0',
    letterSpacing: '0.05em',
  },
  subtitle: {
    fontFamily: 'var(--font-body)',
    fontSize: 16,
    color: 'var(--on-surface-variant)',
    margin: '0 0 32px 0',
  },
  countdownBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    width: 200,
    height: 200,
    borderRadius: '50%',
    border: '8px solid #ff4444',
    marginBottom: 32,
  },
  countdownNumber: {
    fontFamily: 'var(--font-display)',
    fontSize: 84,
    fontWeight: 800,
    color: '#ff4444',
    lineHeight: 1,
  },
  countdownLabel: {
    fontFamily: 'var(--font-body)',
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--on-surface)',
    letterSpacing: '0.1em',
    marginTop: 8,
  },
  info: {
    fontFamily: 'var(--font-body)',
    fontSize: 14,
    color: 'var(--on-surface)',
    lineHeight: 1.5,
    margin: '0 0 32px 0',
  },
  cancelBtn: {
    width: '100%',
    padding: '24px 0',
    background: 'var(--surface-container-high)',
    color: 'var(--on-surface)',
    border: '2px solid var(--outline-variant)',
    borderRadius: 16,
    fontFamily: 'var(--font-display)',
    fontSize: 18,
    fontWeight: 800,
    cursor: 'pointer',
    transition: 'all 0.2s',
  }
};
