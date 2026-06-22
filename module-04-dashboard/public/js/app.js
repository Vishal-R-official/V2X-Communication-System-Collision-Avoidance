/**
 * app.js — V2X Dashboard Main Orchestrator
 *
 * Wires together:
 *   WsClient      → receives live telemetry + alerts from Module 01 WS Bridge
 *   ApiClient     → polls Module 02 Risk Engine REST API for analytics
 *   MapRenderer   → Leaflet map with vehicle markers, trails, alert zones
 *   drawBarChart  → alert type distribution canvas chart
 *   drawSparkline → risk score history canvas chart
 *
 * All DOM manipulation is centralised here for auditability.
 */

import { WsClient }     from './ws-client.js';
import { ApiClient }    from './api-client.js';
import { MapRenderer }  from './map-renderer.js';
import { drawBarChart, drawSparkline } from './charts.js';

// ─── State ───────────────────────────────────────────────────────────────────

const state = {
  vehicles:       new Map(),   // vehicleId → latest telemetry payload
  alertHistory:   [],          // live alerts from WS (capped at MAX_ALERTS)
  incidentLog:    [],          // from REST API (Module 02 alert history)
  telemetryLog:   [],          // raw telemetry rows (capped at MAX_TELEM)
  riskHistory:    [],          // rolling risk scores for sparkline (capped at 60)
  alertTypeCounts: {},         // { type: count } from incident log
  kpiCounts:      { critical: 0, high: 0, medium: 0, low: 0 },
  totalRx:        0,
  totalAlerts:    0,
  telemetryPaused: false,
  selectedVehicle: null,
};

const MAX_ALERTS  = 50;
const MAX_TELEM   = 80;
const MAX_RISK_PTS = 60;

// ─── DOM references ───────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

const dom = {
  clock:           $('clock'),
  wsStatusPill:    $('ws-status-pill'),
  wsStatusLabel:   $('ws-status-label'),
  apiStatusPill:   $('api-status-pill'),
  apiStatusLabel:  $('api-status-label'),
  msgRate:         $('msg-rate'),
  activeVehicles:  $('active-vehicles'),

  alertBanner:      $('alert-banner'),
  alertBannerType:  $('alert-banner-type'),
  alertBannerDets:  $('alert-banner-details'),
  alertBannerClose: $('alert-banner-close'),

  fleetList:       $('fleet-list'),
  fleetCount:      $('fleet-count'),
  telemetryStream: $('telemetry-stream'),
  alertFeed:       $('alert-feed'),
  alertCount:      $('alert-count'),
  incidentLog:     $('incident-log'),
  incidentCount:   $('incident-count'),

  pairsEvaluated:  $('pairs-evaluated'),
  alertsIssued:    $('alerts-issued'),
  engineUptime:    $('engine-uptime'),
  analyticsTs:     $('analytics-update-ts'),

  kpiCritical:     $('kpi-critical'),
  kpiHigh:         $('kpi-high'),
  kpiMedium:       $('kpi-medium'),
  kpiLow:          $('kpi-low'),

  chartTypes:      $('chart-alert-types'),
  chartSparkline:  $('chart-risk-sparkline'),

  mapCenterBtn:    $('map-center-btn'),
  mapTrailsBtn:    $('map-trails-btn'),
  mapZonesBtn:     $('map-alert-zones-btn'),

  telemPauseBtn:   $('telemetry-pause-btn'),
  alertsClearBtn:  $('alerts-clear-btn'),

  sbWsUrl:         $('sb-ws-url'),
  sbApiUrl:        $('sb-api-url'),
  sbTotalRx:       $('sb-total-rx'),
  sbTotalAlerts:   $('sb-total-alerts'),
};

// ─── Utilities ────────────────────────────────────────────────────────────────

function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour12: false });
}

function fmtUptime(startIso) {
  if (!startIso) return '—';
  const secs = Math.floor((Date.now() - new Date(startIso)) / 1000);
  const h = String(Math.floor(secs / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function severityClass(sev) {
  return ['critical','high','medium','low'].includes(sev) ? sev : 'low';
}

function alertTypeLabel(t) {
  return (t || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// ─── Clock ────────────────────────────────────────────────────────────────────

function tickClock() {
  dom.clock.textContent = new Date().toLocaleTimeString('en-GB', { hour12: false });
}
setInterval(tickClock, 1000);
tickClock();

// ─── Map Renderer ─────────────────────────────────────────────────────────────

const map = new MapRenderer('map');
map.init();

// ─── Fleet Panel ─────────────────────────────────────────────────────────────

function renderFleet() {
  const vehicles = [...state.vehicles.values()];

  dom.fleetCount.textContent     = vehicles.length;
  dom.activeVehicles.textContent = vehicles.length;

  if (!vehicles.length) {
    dom.fleetList.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">📡</div>
        <p>Waiting for vehicles…</p>
      </div>`;
    return;
  }

  dom.fleetList.innerHTML = vehicles.map(v => {
    const spd    = (v.speed   ?? 0).toFixed(1);
    const hdg    = (v.heading ?? 0).toFixed(0);
    const lat    = v.location?.lat?.toFixed(4) ?? '—';
    const status = v.speed > 5 ? 'active' : 'idle';
    const sel    = state.selectedVehicle === v.vehicle_id ? 'is-selected' : '';

    return `
    <div class="vehicle-card ${sel}" data-vid="${v.vehicle_id}">
      <div class="vehicle-card__header">
        <div class="vehicle-card__status-dot ${status}"></div>
        <span class="vehicle-card__id">${v.vehicle_id}</span>
        <span class="vehicle-card__status">${status}</span>
      </div>
      <div class="vehicle-card__metrics">
        <div class="vehicle-metric">
          <span class="vehicle-metric__val">${spd}</span>
          <span class="vehicle-metric__label">km/h</span>
        </div>
        <div class="vehicle-metric">
          <span class="vehicle-metric__val">${hdg}°</span>
          <span class="vehicle-metric__label">hdg</span>
        </div>
        <div class="vehicle-metric">
          <span class="vehicle-metric__val">${lat}</span>
          <span class="vehicle-metric__label">lat</span>
        </div>
      </div>
    </div>`;
  }).join('');

  // Click to select / fly-to
  dom.fleetList.querySelectorAll('.vehicle-card').forEach(card => {
    card.addEventListener('click', () => {
      state.selectedVehicle = card.dataset.vid;
      renderFleet();
    });
  });
}

// ─── Telemetry Stream Panel ───────────────────────────────────────────────────

function appendTelemetryRow(payload) {
  if (state.telemetryPaused) return;

  const { vehicle_id, speed, heading, timestamp } = payload;
  const ts  = fmtTime(timestamp || new Date().toISOString());
  const lat = payload.location?.lat?.toFixed(4) ?? '?';
  const lon = payload.location?.lon?.toFixed(4) ?? '?';

  const row = document.createElement('div');
  row.className = `telemetry-row ${vehicle_id}`;
  row.innerHTML = `
    <span class="telemetry-row__ts">${ts}</span>
    <span class="telemetry-row__id">${vehicle_id}</span>
    <span class="telemetry-row__data">${(speed||0).toFixed(1)} km/h  ${(heading||0).toFixed(0)}°  [${lat}, ${lon}]</span>`;

  // Prepend so newest is at top
  if (dom.telemetryStream.firstChild?.classList?.contains('empty-state')) {
    dom.telemetryStream.innerHTML = '';
  }
  dom.telemetryStream.insertBefore(row, dom.telemetryStream.firstChild);

  state.telemetryLog.unshift(payload);
  if (state.telemetryLog.length > MAX_TELEM) {
    state.telemetryLog.pop();
    dom.telemetryStream.lastChild?.remove();
  }
}

// ─── Alert Feed Panel ─────────────────────────────────────────────────────────

function prependAlertCard(alert) {
  const sev  = severityClass(alert.severity);
  const type = alertTypeLabel(alert.type);
  const ts   = fmtTime(alert.timestamp);
  const risk = alert.meta?.risk_score?.toFixed(2) ?? '—';
  const dist = alert.meta?.min_dist_m?.toFixed(0)  ?? '—';
  const ttc  = alert.meta?.ttc_s?.toFixed(1)       ?? '—';

  const card = document.createElement('div');
  card.className = `alert-card ${sev}`;
  card.innerHTML = `
    <div class="alert-card__header">
      <span class="severity-tag ${sev}">${sev}</span>
      <span class="alert-card__type">${type}</span>
      <span class="alert-card__ts">${ts}</span>
    </div>
    <div class="alert-card__pair">
      ${alert.target_vehicle_id} ← ${alert.source_vehicle_id || '?'}
    </div>
    <div class="alert-card__details">${alert.details || ''}</div>
    <div class="alert-card__meta">
      <div class="alert-meta-item">
        <span class="alert-meta-item__val">${risk}</span>
        <span class="alert-meta-item__label">Risk</span>
      </div>
      <div class="alert-meta-item">
        <span class="alert-meta-item__val">${dist}m</span>
        <span class="alert-meta-item__label">MinDist</span>
      </div>
      <div class="alert-meta-item">
        <span class="alert-meta-item__val">${ttc}s</span>
        <span class="alert-meta-item__label">TTC</span>
      </div>
    </div>`;

  if (dom.alertFeed.firstChild?.classList?.contains('empty-state')) {
    dom.alertFeed.innerHTML = '';
  }
  dom.alertFeed.insertBefore(card, dom.alertFeed.firstChild);

  state.alertHistory.unshift(alert);
  if (state.alertHistory.length > MAX_ALERTS) {
    state.alertHistory.pop();
    dom.alertFeed.lastChild?.remove();
  }

  dom.alertCount.textContent = state.alertHistory.length;
}

// ─── Critical Alert Banner ────────────────────────────────────────────────────

let bannerTimer = null;
function showBanner(alert) {
  dom.alertBannerType.textContent = alertTypeLabel(alert.type);
  dom.alertBannerDets.textContent = alert.details || '';
  dom.alertBanner.hidden = false;

  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { dom.alertBanner.hidden = true; }, 6000);
}

dom.alertBannerClose.addEventListener('click', () => {
  dom.alertBanner.hidden = true;
  clearTimeout(bannerTimer);
});

// ─── Incident Log (from REST API) ─────────────────────────────────────────────

function renderIncidentLog(alerts) {
  if (!alerts?.length) return;

  state.incidentLog = alerts;
  dom.incidentCount.textContent = alerts.length;

  // Reset KPI and type counts
  const kpi    = { critical: 0, high: 0, medium: 0, low: 0 };
  const types  = {};
  const scores = [];

  alerts.forEach(a => {
    const sev = a.severity || 'low';
    if (kpi[sev] !== undefined) kpi[sev]++;
    types[a.type] = (types[a.type] || 0) + 1;
    if (a.meta?.risk_score != null) scores.push(a.meta.risk_score);
  });

  state.kpiCounts      = kpi;
  state.alertTypeCounts = types;

  // KPI cards
  dom.kpiCritical.querySelector('.kpi-card__val').textContent = kpi.critical;
  dom.kpiHigh    .querySelector('.kpi-card__val').textContent = kpi.high;
  dom.kpiMedium  .querySelector('.kpi-card__val').textContent = kpi.medium;
  dom.kpiLow     .querySelector('.kpi-card__val').textContent = kpi.low;

  // Charts
  drawBarChart(dom.chartTypes, types);

  // Use last MAX_RISK_PTS scores for sparkline
  const sparkData = scores.slice(-MAX_RISK_PTS);
  if (sparkData.length) {
    state.riskHistory = sparkData;
    drawSparkline(dom.chartSparkline, sparkData);
  }

  // Incident log rows
  dom.incidentLog.innerHTML = '';
  const top30 = alerts.slice(0, 30);
  if (!top30.length) {
    dom.incidentLog.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">📋</div>
        <p>No incidents recorded</p>
      </div>`;
    return;
  }

  top30.forEach(a => {
    const sev  = severityClass(a.severity);
    const row  = document.createElement('div');
    row.className = `incident-row ${sev}`;
    row.innerHTML = `
      <span class="incident-row__ts">${fmtTime(a.timestamp)}</span>
      <div class="incident-row__body">
        <div class="incident-row__pair">
          ${a.target_vehicle_id} ← ${a.source_vehicle_id || '?'}
        </div>
        <div class="incident-row__desc">${alertTypeLabel(a.type)}</div>
      </div>
      <span class="incident-row__risk">${a.meta?.risk_score?.toFixed(2) ?? '—'}</span>`;
    dom.incidentLog.appendChild(row);
  });
}

// ─── Risk Engine Stats ────────────────────────────────────────────────────────

function renderStats(stats) {
  if (!stats) return;
  dom.pairsEvaluated.textContent = stats.pairsEvaluated ?? '—';
  dom.alertsIssued  .textContent = stats.alerts?.generated ?? '—';
  dom.engineUptime  .textContent = fmtUptime(stats.startTime);
  dom.analyticsTs   .textContent = new Date().toLocaleTimeString('en-GB');
}

// ─── WS Status UI ────────────────────────────────────────────────────────────

function setWsStatus(state) {
  dom.wsStatusPill.className = `status-pill ${state}`;
  dom.wsStatusLabel.textContent =
    state === 'connected'    ? 'WS Connected'    :
    state === 'connecting'   ? 'Connecting…'     :
    'WS Disconnected';
}

// ─── API Status UI ────────────────────────────────────────────────────────────

function setApiStatus(ok) {
  dom.apiStatusPill.className = `status-pill ${ok ? 'connected' : 'disconnected'}`;
  dom.apiStatusLabel.textContent = ok ? 'Risk Engine' : 'Risk Engine ✗';
}

// ─── Map toolbar ─────────────────────────────────────────────────────────────

dom.mapCenterBtn.addEventListener('click', () => map.centerOnVehicles());
dom.mapTrailsBtn.addEventListener('click', () => {
  const on = map.toggleTrails();
  dom.mapTrailsBtn.classList.toggle('active', on);
});
dom.mapZonesBtn.addEventListener('click', () => {
  const on = map.toggleAlertZones();
  dom.mapZonesBtn.classList.toggle('active', on);
});
dom.mapTrailsBtn.classList.add('active');
dom.mapZonesBtn .classList.add('active');

// ─── Telemetry pause ─────────────────────────────────────────────────────────

dom.telemPauseBtn.addEventListener('click', () => {
  state.telemetryPaused = !state.telemetryPaused;
  dom.telemPauseBtn.style.borderColor = state.telemetryPaused ? 'var(--col-medium)' : '';
  dom.telemPauseBtn.style.color       = state.telemetryPaused ? 'var(--col-medium)' : '';
  dom.telemPauseBtn.title = state.telemetryPaused ? 'Resume stream' : 'Pause stream';
});

// ─── Alerts clear ────────────────────────────────────────────────────────────

dom.alertsClearBtn.addEventListener('click', () => {
  state.alertHistory = [];
  dom.alertFeed.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__icon">✅</div>
      <p>No alerts — all clear</p>
    </div>`;
  dom.alertCount.textContent = '0';
});

// ─── Boot: Load config then start clients ─────────────────────────────────────

async function boot() {
  let cfg = { wsBridgeUrl: 'ws://127.0.0.1:8080', riskApiUrl: '/proxy' };
  try {
    const res = await fetch('/config.json');
    if (res.ok) cfg = await res.json();
  } catch { /* Use defaults */ }

  // Update statusbar
  dom.sbWsUrl .textContent = cfg.wsBridgeUrl;
  dom.sbApiUrl.textContent = cfg.riskApiUrl;

  // ── WebSocket Client ──────────────────────────────────────────────

  const ws = new WsClient(cfg.wsBridgeUrl);

  ws.addEventListener('status', ({ detail }) => {
    setWsStatus(detail.state);
  });

  ws.addEventListener('rate', ({ detail }) => {
    dom.msgRate.textContent = detail.msgsPerSec;
  });

  ws.addEventListener('telemetry', ({ detail }) => {
    const { payload } = detail;
    if (!payload?.vehicle_id) return;

    state.totalRx++;
    dom.sbTotalRx.textContent = state.totalRx;

    // Update vehicle state
    state.vehicles.set(payload.vehicle_id, payload);

    // Update map
    map.updateVehicle(payload);

    // Update fleet panel (throttle to avoid thrashing DOM)
    renderFleet();

    // Telemetry stream
    appendTelemetryRow(payload);
  });

  ws.addEventListener('alert', ({ detail }) => {
    const { payload } = detail;
    if (!payload?.type) return;

    state.totalAlerts++;
    dom.sbTotalAlerts.textContent = state.totalAlerts;

    // Alert feed
    prependAlertCard(payload);

    // Map alert zone
    map.showAlertZone(payload);

    // Critical banner
    if (payload.severity === 'critical') showBanner(payload);

    // Push risk score to sparkline history
    if (payload.meta?.risk_score != null) {
      state.riskHistory.push(payload.meta.risk_score);
      if (state.riskHistory.length > MAX_RISK_PTS) state.riskHistory.shift();
      drawSparkline(dom.chartSparkline, state.riskHistory);
    }
  });

  ws.connect();

  // ── REST API Client ───────────────────────────────────────────────

  const api = new ApiClient({
    baseUrl:    '/proxy',
    intervalMs: 3000,
    onStats:    renderStats,
    onAlerts:   renderIncidentLog,
    onStatus:   ({ ok }) => setApiStatus(ok),
  });

  api.start();
}

boot();
