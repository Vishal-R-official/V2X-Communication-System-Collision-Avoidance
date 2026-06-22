/**
 * ws-client.js
 *
 * Manages the WebSocket connection to Module 01's WS Bridge.
 * Emits typed events so the rest of the app stays decoupled.
 *
 * Events emitted on the returned EventTarget:
 *   'telemetry'    → { topic, payload, ts }
 *   'alert'        → { topic, payload, ts }
 *   'system'       → { event, ... }
 *   'status'       → { state: 'connecting'|'connected'|'disconnected', url }
 *   'rate'         → { msgsPerSec: number }
 */

export class WsClient extends EventTarget {
  /**
   * @param {string} url  WebSocket URL, e.g. ws://127.0.0.1:8080
   */
  constructor(url) {
    super();
    this._url         = url;
    this._ws          = null;
    this._reconnTimer = null;
    this._reconnDelay = 2000;
    this._maxDelay    = 30000;

    // Rate tracking
    this._msgCount    = 0;
    this._rateTimer   = null;
  }

  /** Connect (or reconnect) to the WS bridge. */
  connect() {
    this._clearReconnect();
    this._emit('status', { state: 'connecting', url: this._url });

    try {
      this._ws = new WebSocket(this._url);
    } catch (err) {
      this._scheduleReconnect();
      return;
    }

    this._ws.addEventListener('open', () => {
      this._reconnDelay = 2000;   // Reset backoff
      this._emit('status', { state: 'connected', url: this._url });
      this._startRateTracker();

      // Subscribe to all topics (empty filters = receive everything)
      this._send({ action: 'clear_filters' });
    });

    this._ws.addEventListener('message', (event) => {
      this._msgCount++;
      let envelope;
      try { envelope = JSON.parse(event.data); }
      catch { return; }

      const { type, topic, payload, ts, event: sysEvent, ...rest } = envelope;

      if (type === 'telemetry') this._emit('telemetry', { topic, payload, ts });
      else if (type === 'alert') this._emit('alert', { topic, payload, ts });
      else if (type === 'system') this._emit('system', { event: sysEvent, ...rest });
    });

    this._ws.addEventListener('close', () => {
      this._stopRateTracker();
      this._emit('status', { state: 'disconnected', url: this._url });
      this._scheduleReconnect();
    });

    this._ws.addEventListener('error', () => {
      // 'close' will follow — nothing extra needed
    });
  }

  /** Close the connection permanently (no reconnect). */
  close() {
    this._clearReconnect();
    this._stopRateTracker();
    if (this._ws) {
      this._ws.close();
      this._ws = null;
    }
  }

  // ─── Private ────────────────────────────────────────────────────────

  _send(obj) {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      this._ws.send(JSON.stringify(obj));
    }
  }

  _emit(type, detail) {
    this.dispatchEvent(Object.assign(new Event(type), { detail }));
  }

  _scheduleReconnect() {
    this._reconnTimer = setTimeout(() => {
      this._reconnDelay = Math.min(this._reconnDelay * 1.5, this._maxDelay);
      this.connect();
    }, this._reconnDelay);
  }

  _clearReconnect() {
    if (this._reconnTimer) { clearTimeout(this._reconnTimer); this._reconnTimer = null; }
  }

  _startRateTracker() {
    this._msgCount  = 0;
    this._rateTimer = setInterval(() => {
      this._emit('rate', { msgsPerSec: this._msgCount });
      this._msgCount = 0;
    }, 1000);
  }

  _stopRateTracker() {
    if (this._rateTimer) { clearInterval(this._rateTimer); this._rateTimer = null; }
  }
}
