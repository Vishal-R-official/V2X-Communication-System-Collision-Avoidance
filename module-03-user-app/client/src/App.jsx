import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useApp } from './context/AppContext.jsx';
import SplashScreen        from './pages/SplashScreen.jsx';
import GalaxyLoadingScreen from './pages/GalaxyLoadingScreen.jsx';
import HUDPage             from './pages/HUDPage.jsx';
import AlertHistoryPage    from './pages/AlertHistoryPage.jsx';
import DrivingLogsPage     from './pages/DrivingLogsPage.jsx';
import SettingsPage        from './pages/SettingsPage.jsx';
import ProfilePage         from './pages/ProfilePage.jsx';
import BottomNav           from './components/BottomNav.jsx';
import AlertModal          from './components/AlertModal.jsx';
import WarningBanner       from './components/WarningBanner.jsx';
import ConnectivityBanner  from './components/ConnectivityBanner.jsx';
import CrashSosModal       from './components/CrashSosModal.jsx';
import { useCrashDetection } from './hooks/useCrashDetection.js';

export default function App() {
  const [preSplashDone, setPreSplashDone] = useState(false);
  const [splashDone, setSplashDone]       = useState(false);
  const { state, actions } = useApp();

  // PRD-05: Enable crash detection globally
  useCrashDetection();

  if (!preSplashDone) {
    return <GalaxyLoadingScreen onEnter={() => setPreSplashDone(true)} />;
  }

  if (!splashDone) {
    return <SplashScreen onDone={() => setSplashDone(true)} />;
  }

  // Mandatory registration & location check
  if (!state.user) {
    return <OnboardingPrompt />;
  }

  return (
    <div className="app-shell" style={{ filter: state.settings.dimDisplay ? 'brightness(0.6)' : 'none', transition: 'filter 0.3s' }}>
      {/* PRD-02 FR-03: connectivity status banner */}
      <ConnectivityBanner />

      {/* Sidebar on desktop / bottom bar on mobile */}
      <BottomNav />

      <div className="page-content">
        <Routes>
          <Route path="/"         element={<Navigate to="/hud" replace />} />
          <Route path="/hud"      element={<HUDPage />} />
          <Route path="/alerts"   element={<AlertHistoryPage />} />
          <Route path="/logs"     element={<DrivingLogsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/profile"  element={<ProfilePage />} />
          <Route path="*"         element={<Navigate to="/hud" replace />} />
        </Routes>
      </div>

      {/* AlertModal sits outside page-content so it overlays the full shell */}
      <AlertModal />
      <WarningBanner />
      <CrashSosModal />

      {/* Toasts (show when muted) */}
      <div style={{
        position: 'absolute',
        top: 0, left: 0, right: 0,
        zIndex: 1000,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        paddingTop: 16,
        gap: 8
      }}>
        {state.toasts.map((toast) => (
          <Toast 
            key={toast._toastId} 
            alert={toast} 
            onDismiss={() => actions.dismissToast(toast._toastId)} 
            notificationStyle={state.settings.notificationStyle || 'stealth'}
          />
        ))}
      </div>

    </div>
  );
}

function Toast({ alert, onDismiss, notificationStyle }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 8000);
    return () => clearTimeout(t);
  }, [onDismiss]);

  const sev = (alert.severity || '').toLowerCase();
  const typeStr = alert.type || alert.alert_type || '';
  const isCrit = sev === 'high' || sev === 'critical' || typeStr.includes('collision') || typeStr.includes('ambulance');
  const typeLabel = typeStr.replace(/_/g, ' ').toUpperCase();
  const vehicleLabel = alert.vehicle_id || alert.target_vehicle_id || 'UNKNOWN';
  
  const accentColor = isCrit ? '#FFB300' : '#00E5FF'; // Amber for critical, Cyan for info

  if (notificationStyle === 'minimal') {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'var(--surface-container-high)',
        border: `1px solid ${accentColor}`,
        borderRadius: 999, padding: '6px 12px 6px 6px',
        boxShadow: `0 4px 12px rgba(0,0,0,0.5)`,
        pointerEvents: 'auto',
        animation: 'v2x-toast-in 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
      }}>
        <div style={{ width: 24, height: 24, borderRadius: '50%', background: accentColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#000' }}>
          <span className="icon" style={{ fontSize: 16 }}>{isCrit ? 'warning' : 'info'}</span>
        </div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 700, color: '#fff', letterSpacing: '0.02em' }}>
          {typeLabel}
        </div>
        <button onClick={onDismiss} style={{ background: 'none', border: 'none', color: 'var(--outline)', cursor: 'pointer', padding: 0, marginLeft: 4, display: 'flex' }}>
          <span className="icon" style={{ fontSize: 16 }}>close</span>
        </button>
      </div>
    );
  }

  if (notificationStyle === 'primary') {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        background: `linear-gradient(135deg, var(--surface-container-high), var(--surface-container))`,
        borderLeft: `4px solid ${isCrit ? 'var(--alert-critical)' : 'var(--alert-warning)'}`,
        borderRadius: '0 8px 8px 0', padding: '12px 16px',
        boxShadow: `0 4px 20px rgba(0,0,0,0.6)`,
        pointerEvents: 'auto',
        width: '90%', maxWidth: 360,
        animation: 'v2x-toast-in 0.3s ease forwards',
      }}>
        <span className="icon" style={{ fontSize: 24, color: isCrit ? 'var(--alert-critical)' : 'var(--alert-warning)' }}>
          {isCrit ? 'warning' : 'info'}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, color: 'var(--on-surface)' }}>
            {typeLabel}
          </div>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
            Vehicle {vehicleLabel}
          </div>
        </div>
        <button onClick={onDismiss} style={{ background: 'none', border: 'none', color: 'var(--outline)', cursor: 'pointer', padding: 4, display: 'flex' }}>
          <span className="icon" style={{ fontSize: 20 }}>close</span>
        </button>
      </div>
    );
  }

  // Default: Stealth HUD
  const bg = '#1a2025'; // surface-container from Stealth HUD
  const border = '#252b30'; // surface-container-high
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 16,
      background: bg,
      border: `1px solid ${border}`,
      borderRadius: 8,
      padding: '12px 16px',
      boxShadow: `0 4px 20px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.05)`,
      pointerEvents: 'auto',
      animation: 'v2x-toast-in 0.3s ease forwards',
      position: 'relative',
      overflow: 'hidden',
      width: '90%', maxWidth: 400
    }}>
      {/* Left Icon */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 32,
        height: 32,
        borderRadius: 4,
        background: `rgba(${isCrit ? '255,179,0' : '0,229,255'}, 0.1)`,
        color: accentColor
      }}>
        <span className="icon" style={{ fontSize: 20 }}>
          notifications_off
        </span>
      </div>

      {/* Center Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ 
          fontFamily: "'Atkinson Hyperlegible Next', sans-serif", 
          fontSize: 14, 
          fontWeight: 600, 
          color: '#dde3ea',
          letterSpacing: '0.01em',
          lineHeight: 1.2
        }}>
          V2X ALERT MUTED
        </div>
        <div style={{ 
          fontFamily: "'Space Grotesk', monospace", 
          fontSize: 11, 
          color: '#bac9cc',
          letterSpacing: '0.05em',
          marginTop: 4,
          whiteSpace: 'nowrap', 
          overflow: 'hidden', 
          textOverflow: 'ellipsis',
          textTransform: 'uppercase'
        }}>
          {typeLabel} &middot; {vehicleLabel}
        </div>
      </div>

      {/* Right Close */}
      <button onClick={onDismiss} style={{ 
        background: 'transparent', 
        border: 'none', 
        color: '#849396', 
        cursor: 'pointer', 
        padding: 4,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}>
        <span className="icon" style={{ fontSize: 18 }}>close</span>
      </button>
      
      {/* Accent Line */}
      <div style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        height: 2,
        width: '100%',
        background: `linear-gradient(90deg, ${accentColor}, transparent)`,
        opacity: 0.8
      }} />
    </div>
  );
}

// ─── Onboarding ─────────────────────────────────────────────────────────────

function OnboardingPrompt() {
  const { actions } = useApp();
  const [vid, setVid] = useState('');
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleStart = async (e) => {
    e.preventDefault();
    if (!vid) return;
    setLoading(true);
    setStatus('Requesting location access...');

    try {
      // 1. Ask for location permission immediately
      try {
        await new Promise((resolve, reject) => {
          if (!navigator.geolocation) {
            return reject(new Error('Geolocation not supported'));
          }
          navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 });
        });
        actions.setLocationPermission('granted');
      } catch (err) {
        // Fallback to demo mode on ANY geolocation failure (denied, timeout, unavailable, unsupported)
        console.warn('Geolocation failed, falling back to Demo Mode:', err.message);
        actions.setLocationPermission('denied');
      }

      setStatus('Registering vehicle...');
      // 2. Register
      const res = await fetch('/api/vehicles/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vehicle_id: vid.toUpperCase(), name: 'Driver', type: 'car' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to register');

      actions.login({ vehicleId: data.vehicle_id, name: 'Driver', type: 'car' }, data.token);
    } catch (err) {
      setStatus(`Error: ${err.message}`);
      setLoading(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 2000,
      background: 'var(--surface)',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: 20
    }}>
      <div style={{
        background: 'var(--surface-container)',
        padding: 30, borderRadius: 20,
        border: '1px solid var(--outline-variant)',
        width: '100%', maxWidth: 400,
        display: 'flex', flexDirection: 'column', gap: 20
      }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'rgba(0,212,232,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="icon" style={{ fontSize: 40, color: 'var(--primary)' }}>my_location</span>
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 24, color: 'var(--on-surface)', margin: '0 0 8px 0' }}>Welcome to V2X</h2>
          <p style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--on-surface-variant)', margin: 0, lineHeight: 1.5 }}>
            To begin tracking your vehicle and receiving safety alerts, please enter a unique Vehicle ID and grant location access.
          </p>
        </div>

        <form onSubmit={handleStart} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input 
            value={vid} onChange={e => setVid(e.target.value.toUpperCase())}
            placeholder="e.g. V2X-USER-01" required maxLength={16}
            style={{
              width: '100%', height: 48, padding: '0 16px', borderRadius: 12,
              background: 'var(--surface-container-high)', border: '1px solid var(--outline-variant)',
              color: 'var(--on-surface)', fontFamily: 'var(--font-body)', fontSize: 16, outline: 'none'
            }}
          />
          <button 
            type="submit" disabled={loading || !vid}
            style={{
              width: '100%', height: 48, borderRadius: 12, border: 'none',
              background: 'var(--primary)', color: '#000',
              fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, cursor: loading ? 'wait' : 'pointer',
              opacity: (loading || !vid) ? 0.7 : 1
            }}
          >
            {loading ? 'INITIALIZING...' : 'ENABLE TRACKING & START'}
          </button>
        </form>

        {status && (
          <div style={{ 
            textAlign: 'center', fontFamily: 'var(--font-body)', fontSize: 12, 
            color: status.includes('Error') ? 'var(--error)' : 'var(--secondary)' 
          }}>
            {status}
          </div>
        )}
      </div>
    </div>
  );
}
