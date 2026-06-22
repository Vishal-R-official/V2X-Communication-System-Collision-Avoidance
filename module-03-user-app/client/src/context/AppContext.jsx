import React, { createContext, useContext, useReducer, useEffect, useCallback, useRef } from 'react';
import { getToken, getUser, storeToken, storeUser, clearToken, isTokenValid, decodeTokenPayload } from '../utils/security.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const MAX_ALERTS   = 200;
const MAX_SESSIONS = 50;
const MAX_QUEUE    = 500; // PRD-02 FR-01: max offline telemetry packets

// PRD-02 FR-04: ordered endpoint list — index 0 is resolved at runtime from config
const WS_ENDPOINTS = [null];

// ─── Initial State ────────────────────────────────────────────────────────────

const initialState = {
  // Auth
  user:  null,   // { vehicleId, name, type }
  token: null,

  // Connection
  wsStatus:     'connecting', // 'connecting' | 'connected' | 'offline'
  mqttConnected: false,

  // Live data
  vehicles:    {},   // vehicleId → telemetry state
  myTelemetry: null, // own GPS

  // Alerts
  alerts:      [],   // ring buffer, most-recent first
  activeAlert: null, // unacknowledged alert for overlay

  // Stats
  stats: {},

  // Settings (persisted)
  settings: {
    sound:             true,
    vibration:         true,
    privacy:           false,
    dimDisplay:        false,
    alertRadius:       500,  // metres
    muted:             false, // suppress modal/sound, show toast
    theme:             'cyan',
    notificationStyle: 'stealth',
    alertSensitivity:  'balanced', // PRD-03 FR-05: 'minimal' | 'balanced' | 'maximum'
    emergencyContacts: [], // PRD-05
  },

  // Driving session
  session:  null, // active session { startTime, distance, maxSpeed, lastLat, lastLon }
  sessions: [],   // historical sessions

  // Simulation
  simulation: {
    running:   false,
    scenario:  null,   // 'head-on' | 'intersection' | 'lane-merge'
    startedAt: null,
    elapsed:   0,
  },

  // Location / Permissions
  locationPermission: 'unknown', // 'unknown' | 'granted' | 'denied' | 'prompt'

  // Crash / SOS (PRD-05)
  crash: {
    detected: false,
    confidence: null,
    countdown: 15,
    gForce: null,
    speedAtImpact: null,
    timestamp: null,
    cancelled: false,
  },
  telemetryHistory: [], // Ring buffer for post-crash snapshots

  // Toast notifications (used when muted=true)
  toasts: [],

  // PRD-03 FR-02: Warning-tier top banner
  warningBanner: null,   // { message, icon, distance_m, _id }

  // PRD-03 FR-03: Alert queue (max 3 shown behind an active Critical modal)
  alertQueue: [],

  // PRD-02 FR-01: Offline telemetry queue
  offlineQueue:     [],     // buffered telemetry packets while offline
  offlineQueueSize: 0,      // exposed for UI
};

// ─── Reducer ─────────────────────────────────────────────────────────────────

function reducer(state, action) {
  switch (action.type) {
    // ── Auth ──────────────────────────────────────────────────────────
    case 'SET_USER':
      return { ...state, user: action.payload.user, token: action.payload.token };
    case 'LOGOUT':
      return { ...state, user: null, token: null };

    // ── Connection ────────────────────────────────────────────────────
    case 'SET_WS_STATUS':
      return { ...state, wsStatus: action.payload };
    case 'SET_MQTT_STATUS':
      return { ...state, mqttConnected: action.payload };

    // ── Vehicles ──────────────────────────────────────────────────────
    case 'UPDATE_VEHICLES':
      return { ...state, vehicles: { ...state.vehicles, ...action.payload } };
    case 'UPDATE_VEHICLE':
      return {
        ...state,
        vehicles: { ...state.vehicles, [action.payload.vehicle_id]: action.payload },
      };
    case 'SET_MY_TELEMETRY':
      return { ...state, myTelemetry: action.payload };

    // ── Alerts ────────────────────────────────────────────────────────
    case 'ADD_ALERT': {
      const p         = action.payload;
      const alertType = (p.type || p.alert_type || '').toLowerCase();
      const sensitivity = state.settings.alertSensitivity || 'balanced';

      // PRD-03 FR-02: expires_at guard — discard stale alerts
      const isExpired = p.expires_at_local
        ? p.expires_at_local < Date.now()
        : p.expires_at && new Date(p.expires_at).getTime() < Date.now();
      if (isExpired) {
        return state; // already expired
      }

      // PRD-03 FR-01: derive tier (1=Critical,2=Warning,3=Advisory,4=Info)
      let tier = p.tier;
      if (!tier) {
        // Ambulance alerts are ALWAYS tier 1 (critical/full-screen), same as collision_warning
        if (alertType.includes('ambulance') || alertType.includes('emergency_vehicle')) {
          tier = 1;
        } else {
          const rs = p.risk_score ?? p.meta?.risk_score ?? 0;
          tier = rs > 0.9 ? 1 : rs >= 0.6 ? 2 : rs >= 0.3 ? 3 : 4;
        }
      }

      // PRD-03 FR-05: sensitivity filter
      if (sensitivity === 'minimal'  && tier > 1) return state;
      if (sensitivity === 'balanced' && tier > 2) return state;
      // 'maximum' — all tiers pass

      // PRD-03 FR-04: speed-based contextual suppression
      // If vehicle is parked/crawling (<5 km/h), suppress all but Critical
      // Crucial fix: if a simulation is running, we must read the simulated vehicle's speed!
      let mySpeed = state.myTelemetry?.speed ?? 999;
      if (state.simulation.running) {
        // First check if our own registered vehicle has simulated telemetry in state.vehicles
        const selfVeh = state.user?.vehicleId ? state.vehicles[state.user.vehicleId] : null;
        if (selfVeh) {
          mySpeed = selfVeh.speed;
        } else {
          // Find ANY simulated vehicle to represent "self" speed
          const SIM_PREFIXES = ['VH_SIM_', 'VH_NORTH', 'VH_EAST', 'VH_HWY', 'VH_USER', 'VH_AMB', 'VH_MERGE'];
          const simSelf = Object.values(state.vehicles).find(v => {
            if (!v || !v.vehicle_id) return false;
            const id = v.vehicle_id.toUpperCase();
            return SIM_PREFIXES.some(prefix => id.startsWith(prefix)) || id === state.user?.vehicleId?.toUpperCase();
          });
          if (simSelf) {
            mySpeed = simSelf.speed;
          } else {
            mySpeed = 60; // Default if no simSelf found yet, ensures alerts pass
          }
        }
      }
      
      if (mySpeed < 5 && tier > 1) return state;

      // Always add to history ring-buffer
      const alerts = [p, ...state.alerts].slice(0, MAX_ALERTS);

      // ── PRD-03 FR-03: 15-second rolling window cap ─────────────────
      // Max 3 non-critical per 15s per alert type
      if (tier > 1) {
        const windowMs  = 15_000;
        const windowCap = 3;
        const recent = state.alerts.filter(a =>
          (a.type || '').toLowerCase() === alertType &&
          (Date.now() - new Date(a.timestamp).getTime()) < windowMs
        );
        if (recent.length >= windowCap) return { ...state, alerts }; // cap reached
      }

      let activeAlert    = state.activeAlert;
      let toasts         = state.toasts;
      let warningBanner  = state.warningBanner;
      let alertQueue     = state.alertQueue;

      // ── Tier routing ───────────────────────────────────────────────
      if (tier === 1) {
        // Critical: full-screen modal, always fires (ignores mute), queue if busy
        if (activeAlert) {
          // PRD-03 FR-03: queue behind active critical (max 3)
          if (alertQueue.length < 3) {
            alertQueue = [...alertQueue, p];
          }
        } else {
          const lastSameType = state.activeAlert &&
            (state.activeAlert.type || '').toLowerCase() === alertType &&
            (Date.now() - new Date(state.activeAlert.timestamp).getTime()) < 20_000;
          if (!lastSameType) activeAlert = p;
        }
      } else if (tier === 2 && !state.settings.muted) {
        // Warning: amber top-banner (PRD-03 FR-02)
        warningBanner = {
          message:    p.details || p.type?.replace(/_/g, ' ').toUpperCase() || 'WARNING',
          icon:       'warning_amber',
          distance_m: p.source_vehicle_distance_m ?? p.meta?.min_dist_m,
          _id:        Date.now(),
        };
      } else if (tier === 3) {
        // Advisory: small toast
        const alreadyVisible = toasts.some(t => t.type === p.type);
        if (!alreadyVisible) {
          toasts = [{ ...p, _toastId: Date.now() }, ...toasts].slice(0, 3);
        }
      }
      // tier === 4 (Info): logged to history only — no UI

      return { ...state, alerts, activeAlert, toasts, warningBanner, alertQueue };
    }
    case 'SHOW_WARNING_BANNER':
      return { ...state, warningBanner: action.payload };
    case 'DISMISS_WARNING_BANNER':
      return { ...state, warningBanner: null };
    case 'ADD_TOAST': {
      const toasts = [action.payload, ...state.toasts].slice(0, 5);
      return { ...state, toasts };
    }
    case 'DISMISS_TOAST': {
      const toasts = state.toasts.filter(t => t._toastId !== action.payload);
      return { ...state, toasts };
    }
    case 'DISMISS_ALERT': {
      // PRD-03 FR-03: dequeue next alert from queue on dismiss
      const [next, ...rest] = state.alertQueue;
      return { ...state, activeAlert: next || null, alertQueue: rest };
    }
    case 'DEQUEUE_ALERT': {
      const [next, ...rest] = state.alertQueue;
      return { ...state, activeAlert: next || null, alertQueue: rest };
    }

    // ── Init (from WS init message) ──────────────────────────────────
    case 'INIT_DATA': {
      const { vehicles, alerts, stats } = action.payload;
      return {
        ...state,
        vehicles:      vehicles || {},
        alerts:        (alerts || []).slice(0, MAX_ALERTS),
        stats:         stats || {},
        wsStatus:      'connected',
        mqttConnected: stats?.connected ?? false,
      };
    }

    // ── Stats ─────────────────────────────────────────────────────────
    case 'SET_STATS':
      return {
        ...state,
        stats:         action.payload,
        mqttConnected: action.payload?.connected ?? false,
      };

    // ── Settings ──────────────────────────────────────────────────────
    case 'SET_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.payload } };

    // ── Sessions ──────────────────────────────────────────────────────
    case 'START_SESSION':
      return { ...state, session: action.payload };
    case 'UPDATE_SESSION':
      return { ...state, session: { ...state.session, ...action.payload } };
    case 'END_SESSION': {
      const sessions = [action.payload, ...state.sessions].slice(0, MAX_SESSIONS);
      return { ...state, session: null, sessions };
    }
    case 'SET_SESSIONS':
      return { ...state, sessions: action.payload };

    // ── Simulation ────────────────────────────────────────────────────
    case 'SET_SIMULATION':
      // Clear myTelemetry on start so HUD uses sim data
      if (action.payload.running && !state.simulation.running) {
        return { ...state, simulation: { ...state.simulation, ...action.payload }, myTelemetry: null };
      }
      return { ...state, simulation: { ...state.simulation, ...action.payload } };

    // ── Location & Crash ──────────────────────────────────────────────
    case 'SET_LOCATION_PERMISSION':
      return { ...state, locationPermission: action.payload };
    case 'CRASH_DETECTED':
      return { ...state, crash: { ...action.payload, detected: true, cancelled: false } };
    case 'CRASH_CANCELLED':
      return { ...state, crash: { ...state.crash, detected: false, cancelled: true } };
    case 'ADD_TELEMETRY_HISTORY':
      return { ...state, telemetryHistory: action.payload };

    // ── PRD-02 FR-01: Offline Queue ────────────────────────────────
    case 'ENQUEUE_TELEMETRY': {
      const q = [...state.offlineQueue, action.payload];
      // FIFO eviction when over cap
      const trimmed = q.length > MAX_QUEUE ? q.slice(q.length - MAX_QUEUE) : q;
      return { ...state, offlineQueue: trimmed, offlineQueueSize: trimmed.length };
    }
    case 'FLUSH_QUEUE':
      return { ...state, offlineQueue: [], offlineQueueSize: 0 };

    default:
      return state;
  }
}

// ─── Context ─────────────────────────────────────────────────────────────────

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const wsRef             = useRef(null);
  const reconnectTimer    = useRef(null);
  const pingTimer         = useRef(null);
  const simPollTimer      = useRef(null);
  // PRD-02 FR-04: endpoint rotation index; always-fresh state snapshot
  const endpointIdxRef    = useRef(0);
  const stateRef          = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);

  // ── Restore persisted data ────────────────────────────────────────
  useEffect(() => {
    const token = getToken();
    const user  = getUser();
    if (token && user && isTokenValid(token)) {
      dispatch({ type: 'SET_USER', payload: { user, token } });
    } else if (token) {
      clearToken();
    }

    try {
      const saved = localStorage.getItem('v2x_settings');
      if (saved) dispatch({ type: 'SET_SETTINGS', payload: JSON.parse(saved) });
    } catch {}

    try {
      const saved = localStorage.getItem('v2x_sessions');
      if (saved) dispatch({ type: 'SET_SESSIONS', payload: JSON.parse(saved) });
    } catch {}
  }, []);

  // ── Persist settings ──────────────────────────────────────────────
  useEffect(() => {
    try { localStorage.setItem('v2x_settings', JSON.stringify(state.settings)); } catch {}
  }, [state.settings]);

  // ── Persist sessions ──────────────────────────────────────────────
  useEffect(() => {
    if (state.sessions.length > 0) {
      try { localStorage.setItem('v2x_sessions', JSON.stringify(state.sessions)); } catch {}
    }
  }, [state.sessions]);

  // ── WebSocket (PRD-02 FR-04: multi-region failover) ──────────────
  const connectWS = useCallback(async () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    dispatch({ type: 'SET_WS_STATUS', payload: 'connecting' });

    // Build endpoint list on first call
    if (!WS_ENDPOINTS[0]) {
      let primary = `ws://${window.location.host}/ws`;
      try {
        const cfg = await fetch('/config.json').then(r => r.json());
        if (cfg.wsUrl) primary = cfg.wsUrl;
        if (cfg.wsUrlFallbacks?.length) {
          WS_ENDPOINTS.splice(0, WS_ENDPOINTS.length, primary, ...cfg.wsUrlFallbacks);
        } else {
          WS_ENDPOINTS[0] = primary;
        }
      } catch {
        WS_ENDPOINTS[0] = primary;
      }
    }

    const endpoints = WS_ENDPOINTS.filter(Boolean);
    const idx       = endpointIdxRef.current % endpoints.length;
    const wsUrl     = endpoints[idx];

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      endpointIdxRef.current = idx; // lock onto working endpoint
      dispatch({ type: 'SET_WS_STATUS', payload: 'connected' });
      clearTimeout(reconnectTimer.current);

      // PRD-02 FR-01: flush offline queue chronologically on reconnect
      const queue     = stateRef.current.offlineQueue;
      const token     = stateRef.current.token;
      const vehicleId = stateRef.current.user?.vehicleId;
      if (queue.length > 0 && token && vehicleId) {
        queue.forEach(payload => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type:       'publish_telemetry',
              vehicle_id: vehicleId,
              token,
              payload,    // already has queued_offline: true
            }));
          }
        });
        dispatch({ type: 'FLUSH_QUEUE' });
      }

      pingTimer.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25_000);
    };

    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      handleWsMessage(msg);
    };

    ws.onclose = () => {
      clearInterval(pingTimer.current);
      dispatch({ type: 'SET_WS_STATUS', payload: 'offline' });
      // FR-04: rotate to next endpoint on each failure
      endpointIdxRef.current = (idx + 1) % Math.max(endpoints.length, 1);
      reconnectTimer.current = setTimeout(connectWS, 3000);
    };

    ws.onerror = () => ws.close();
  }, []); // eslint-disable-line

  // Split message handler to avoid stale closure over state
  const handleWsMessage = useCallback((msg) => {
    switch (msg.type) {
      case 'init': {
        const payload = { ...msg.data };
        if (payload.vehicles) {
          const enrichedVehicles = {};
          Object.entries(payload.vehicles).forEach(([id, v]) => {
            enrichedVehicles[id] = { ...v, _localReceivedAt: Date.now() };
          });
          payload.vehicles = enrichedVehicles;
        }
        dispatch({ type: 'INIT_DATA', payload });
        break;
      }
      case 'telemetry': {
        const enriched = { ...msg.data, _localReceivedAt: Date.now() };
        dispatch({ type: 'UPDATE_VEHICLE', payload: enriched });
        break;
      }
      case 'alert': {
        const alertData = { ...msg.data };
        if (alertData.expires_at && alertData.timestamp) {
          const durationMs = new Date(alertData.expires_at).getTime() - new Date(alertData.timestamp).getTime();
          alertData.expires_at_local = Date.now() + durationMs;
        } else {
          alertData.expires_at_local = Date.now() + 12000; // 12 seconds fallback
        }
        dispatch({ type: 'ADD_ALERT', payload: alertData });
        if (!state.settings?.muted) {
          playAlertSound(alertData);
          if (navigator.vibrate && state.settings?.vibration) navigator.vibrate([300, 100, 300]);
        }
        break;
      }
      case 'stats':
        dispatch({ type: 'SET_STATS', payload: msg.data });
        break;
      case 'broker_offline':
        dispatch({ type: 'SET_MQTT_STATUS', payload: false });
        break;
      default: break;
    }
  }, []);

  useEffect(() => {
    connectWS();
    return () => {
      clearTimeout(reconnectTimer.current);
      clearInterval(pingTimer.current);
      clearInterval(simPollTimer.current);
      wsRef.current?.close();
    };
  }, []); // eslint-disable-line

  // ── Simulation status polling ─────────────────────────────────────
  const pollSimStatus = useCallback(async () => {
    try {
      const res  = await fetch('/api/simulation/status');
      const data = await res.json();
      dispatch({ type: 'SET_SIMULATION', payload: data });
    } catch {}
  }, []);

  useEffect(() => {
    // Poll every 2 seconds when simulation might be running
    simPollTimer.current = setInterval(pollSimStatus, 2000);
    return () => clearInterval(simPollTimer.current);
  }, [pollSimStatus]);

  // ── Public actions ────────────────────────────────────────────────
  const actions = {
    login(user, token) {
      storeToken(token);
      storeUser(user);
      dispatch({ type: 'SET_USER', payload: { user, token } });
    },

    logout() {
      clearToken();
      dispatch({ type: 'LOGOUT' });
    },

    dismissAlert() {
      dispatch({ type: 'DISMISS_ALERT' });
    },

    dismissToast(id) {
      dispatch({ type: 'DISMISS_TOAST', payload: id });
    },

    dismissWarningBanner() {
      dispatch({ type: 'DISMISS_WARNING_BANNER' });
    },

    updateSettings(patch) {
      dispatch({ type: 'SET_SETTINGS', payload: patch });
      if (patch.theme) {
        document.documentElement.className = `theme-${patch.theme}`;
      }
    },

    setMyTelemetry(tel) {
      if (state.simulation.running) return; // Ignore real telemetry during simulation
      
      dispatch({ type: 'SET_MY_TELEMETRY', payload: tel });
      
      // Keep rolling history of telemetry for crash snapshots (max 150 = ~30s at 5Hz)
      const history = [...stateRef.current.telemetryHistory, tel].slice(-150);
      dispatch({ type: 'ADD_TELEMETRY_HISTORY', payload: history });

      const enriched = {
        ...tel,
        original_timestamp: tel.timestamp || new Date().toISOString(),
      };

      if (state.token && wsRef.current?.readyState === WebSocket.OPEN) {
        // Online: publish directly with cloud metadata
        wsRef.current.send(JSON.stringify({
          type:       'publish_telemetry',
          vehicle_id: state.user?.vehicleId,
          token:      state.token,
          payload:    { ...enriched, connection_mode: 'cloud', queued_offline: false },
        }));
      } else if (state.wsStatus !== 'connected') {
        // PRD-02 FR-01: buffer locally when offline (FIFO, max 500)
        dispatch({
          type:    'ENQUEUE_TELEMETRY',
          payload: { ...enriched, connection_mode: 'offline', queued_offline: true },
        });
      }
    },

    startSession(lat, lon) {
      dispatch({
        type: 'START_SESSION',
        payload: {
          id:        crypto.randomUUID?.() || Date.now().toString(),
          startTime: Date.now(),
          distance:  0,
          maxSpeed:  0,
          lastLat:   lat,
          lastLon:   lon,
          path:      [[lat, lon]],
        },
      });
    },

    endSession() {
      if (!state.session) return;
      dispatch({
        type: 'END_SESSION',
        payload: {
          ...state.session,
          endTime:  Date.now(),
          duration: (Date.now() - state.session.startTime) / 1000,
        },
      });
    },

    updateSession(patch) {
      if (!state.session) return;
      dispatch({ type: 'UPDATE_SESSION', payload: patch });
    },

    sendWS(msg) {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(msg));
      }
    },

    async runSimulation(scenario) {
      try {
        dispatch({ type: 'SET_SIMULATION', payload: { running: false, scenario, startedAt: null } });
        const res  = await fetch('/api/simulation/run', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ scenario, vehicleId: stateRef.current?.user?.vehicleId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed');
        dispatch({
          type: 'SET_SIMULATION',
          payload: { running: true, scenario, startedAt: Date.now() },
        });
        return { ok: true, message: data.message };
      } catch (err) {
        return { ok: false, message: err.message };
      }
    },

    async stopSimulation() {
      try {
        await fetch('/api/simulation/stop', { method: 'POST' });
        dispatch({ type: 'SET_SIMULATION', payload: { running: false, scenario: null, startedAt: null } });
      } catch {}
    },

    // ── PRD-05: Crash SOS actions ─────────────────────────────────────
    triggerCrash(payload) {
      dispatch({ type: 'CRASH_DETECTED', payload });
    },
    cancelCrash() {
      dispatch({ type: 'CRASH_CANCELLED' });
    },
    setLocationPermission(perm) {
      dispatch({ type: 'SET_LOCATION_PERMISSION', payload: perm });
    }
  };

  // Sync initial theme on mount
  React.useEffect(() => {
    if (state.settings.theme) {
      document.documentElement.className = `theme-${state.settings.theme}`;
    }
  }, []); // eslint-disable-line

  return (
    <AppContext.Provider value={{ state, actions }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

// ─── Alert Sound (Web Audio API) ──────────────────────────────────────────────

function playAlertSound(alert) {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const type = (alert?.type || alert?.alert_type || '').toLowerCase();

    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type.includes('collision')) {
      // Critical: two-tone siren
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(660, ctx.currentTime + 0.15);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.30);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.55);
    } else if (type.includes('emergency') || type.includes('ambulance')) {
      // Ambulance CRITICAL: 3-pulse two-tone siren (European style)
      osc.type = 'sawtooth';
      // Pulse 1
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(900, ctx.currentTime + 0.25);
      osc.frequency.setValueAtTime(600, ctx.currentTime + 0.25);
      // Pulse 2
      osc.frequency.linearRampToValueAtTime(900, ctx.currentTime + 0.50);
      osc.frequency.setValueAtTime(600, ctx.currentTime + 0.50);
      // Pulse 3
      osc.frequency.linearRampToValueAtTime(900, ctx.currentTime + 0.75);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.0);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 1.0);
    } else {
      // Default: single beep
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.3);
    }
  } catch {}
}
