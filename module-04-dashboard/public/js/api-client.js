/**
 * api-client.js
 *
 * Polls Module 02 Risk Engine REST API (/proxy/api/stats, /proxy/api/alerts)
 * at a configurable interval.  Returns data via callbacks to keep this
 * module UI-agnostic.
 */

export class ApiClient {
  /**
   * @param {object} opts
   * @param {string}   opts.baseUrl        Base URL of proxied API, e.g. '/proxy'
   * @param {number}   [opts.intervalMs]   Poll interval in ms (default 3000)
   * @param {Function} opts.onStats        Called with stats object
   * @param {Function} opts.onAlerts       Called with alerts array
   * @param {Function} opts.onStatus       Called with { ok: boolean, error?: string }
   */
  constructor({ baseUrl = '/proxy', intervalMs = 3000, onStats, onAlerts, onStatus }) {
    this._base      = baseUrl;
    this._interval  = intervalMs;
    this._onStats   = onStats   || (() => {});
    this._onAlerts  = onAlerts  || (() => {});
    this._onStatus  = onStatus  || (() => {});
    this._timer     = null;
    this._running   = false;
  }

  /** Begin polling. */
  start() {
    if (this._running) return;
    this._running = true;
    this._poll();                                // Immediate first fetch
    this._timer = setInterval(() => this._poll(), this._interval);
  }

  /** Stop polling. */
  stop() {
    this._running = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  }

  // ─── Private ────────────────────────────────────────────────────────

  async _poll() {
    try {
      const [stats, alerts] = await Promise.all([
        this._fetch('/api/stats'),
        this._fetch('/api/alerts?limit=100'),
      ]);
      this._onStats(stats);
      this._onAlerts(alerts);
      this._onStatus({ ok: true });
    } catch (err) {
      this._onStatus({ ok: false, error: err.message });
    }
  }

  async _fetch(path) {
    const res = await fetch(this._base + path, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${path}`);
    return res.json();
  }
}
