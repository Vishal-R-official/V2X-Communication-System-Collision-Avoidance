/**
 * formatters.js — Pure utility functions for display formatting
 */

/**
 * Convert m/s → km/h
 * @param {number} ms
 */
export function msToKph(ms) {
  return Math.round((ms || 0) * 3.6);
}

/**
 * Convert decimal degrees heading to compass label
 * @param {number} deg  0–360
 */
export function headingToCompass(deg) {
  if (deg == null || isNaN(deg)) return '---';
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
}

/**
 * Format a GPS coordinate to 5 decimal places
 */
export function formatCoord(val) {
  if (val == null || isNaN(val)) return '---';
  return Number(val).toFixed(5);
}

/**
 * Format speed for display (always integer)
 */
export function formatSpeed(val) {
  if (val == null || isNaN(val)) return '0';
  return Math.round(val).toString();
}

/**
 * Format meters distance
 */
export function formatDistance(meters) {
  if (meters == null || isNaN(meters)) return '0 m';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/**
 * Format duration in seconds → human-readable
 */
export function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return '0s';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * Format ISO timestamp → human readable
 */
export function formatTime(iso) {
  if (!iso) return '--:--';
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      hour:   '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch { return '--:--'; }
}

/**
 * Format ISO timestamp → relative ("2 min ago")
 */
export function formatRelativeTime(iso) {
  if (!iso) return 'unknown';
  const diff = Date.now() - new Date(iso).getTime();
  if (isNaN(diff)) return 'unknown';
  const s = Math.floor(diff / 1000);
  if (s < 5)    return 'just now';
  if (s < 60)   return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60)   return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)   return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/**
 * Format ISO timestamp → date string
 */
export function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  } catch { return '—'; }
}

/**
 * Get severity colour token for an alert
 */
export function alertSeverityColor(alert) {
  const sev = (alert?.severity || alert?.type || '').toLowerCase();
  if (sev.includes('critical') || sev.includes('collision')) return 'var(--alert-critical)';
  if (sev.includes('emergency') || sev.includes('ambulance') || sev.includes('warning')) return 'var(--alert-warning)';
  if (sev.includes('safe') || sev.includes('clear')) return 'var(--alert-safe)';
  return 'var(--alert-info)';
}

/**
 * Get badge class for alert type
 */
export function alertBadgeClass(alert) {
  const sev = (alert?.severity || alert?.type || '').toLowerCase();
  if (sev.includes('critical') || sev.includes('collision')) return 'badge-critical';
  if (sev.includes('warning')  || sev.includes('emergency')) return 'badge-warning';
  if (sev.includes('safe'))    return 'badge-safe';
  return 'badge-info';
}

/**
 * Get icon name for alert type
 */
export function alertIcon(alert) {
  const t = (alert?.type || alert?.alert_type || '').toLowerCase();
  if (t.includes('collision'))  return 'warning';
  if (t.includes('lane'))       return 'merge_type';
  if (t.includes('ambulance') || t.includes('emergency')) return 'emergency';
  if (t.includes('aggressive')) return 'speed';
  return 'notifications';
}

/**
 * Get human-friendly label for alert type
 */
export function alertTypeLabel(alert) {
  const t = (alert?.type || alert?.alert_type || '').toLowerCase();
  if (t.includes('collision'))    return 'Collision Warning';
  if (t.includes('lane_change'))  return 'Lane Change Warning';
  if (t.includes('emergency'))    return 'Emergency Vehicle';
  if (t.includes('ambulance'))    return 'Ambulance Detected';
  if (t.includes('aggressive'))   return 'Aggressive Driver';
  if (t.includes('hazard'))       return 'Hazard Ahead';
  return 'V2X Alert';
}
