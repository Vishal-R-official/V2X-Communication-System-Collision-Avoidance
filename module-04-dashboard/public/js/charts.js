/**
 * charts.js
 *
 * Pure-canvas chart primitives for the analytics panel.
 * No external chart library — keeps the bundle zero-dependency.
 *
 * Exports:
 *   BarChart      — horizontal bar chart for alert-type distribution
 *   Sparkline     — rolling line chart for risk score history
 */

// ─── Shared drawing helpers ───────────────────────────────────────────────────

function dpr()        { return window.devicePixelRatio || 1; }
function hex2rgba(hex, a) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${a})`;
}

function setupHiDPI(canvas) {
  const rect  = canvas.getBoundingClientRect();
  const ratio = dpr();
  canvas.width  = rect.width  * ratio;
  canvas.height = rect.height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  return { ctx, w: rect.width, h: rect.height };
}

// ─── BarChart ─────────────────────────────────────────────────────────────────

/**
 * Horizontal bar chart showing alert type counts.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Record<string, number>} data   e.g. { collision_warning: 5, lane_change_warning: 2 }
 */
export function drawBarChart(canvas, data) {
  const { ctx, w, h } = setupHiDPI(canvas);

  ctx.clearRect(0, 0, w, h);

  const entries = Object.entries(data).sort((a,b) => b[1] - a[1]);
  if (!entries.length) {
    ctx.fillStyle = '#475569';
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No data yet', w / 2, h / 2);
    return;
  }

  const max       = Math.max(...entries.map(e => e[1]), 1);
  const barH      = Math.floor((h - 4) / entries.length) - 4;
  const labelW    = 120;
  const barAreaW  = w - labelW - 30;

  const COLOURS = {
    collision_warning:   '#ef4444',
    lane_change_warning: '#f97316',
    hard_braking:        '#eab308',
    hazard_ahead:        '#a855f7',
    default:             '#3b82f6',
  };

  entries.forEach(([type, count], i) => {
    const y      = i * (barH + 4) + 2;
    const barW   = (count / max) * barAreaW;
    const colour = COLOURS[type] || COLOURS.default;

    // Label
    ctx.fillStyle = '#94a3b8';
    ctx.font      = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    const label   = type.replace(/_/g, ' ').replace('warning','warn');
    ctx.fillText(label, labelW - 4, y + barH / 2 + 4);

    // Bar background
    ctx.fillStyle = hex2rgba(colour, 0.08);
    ctx.beginPath();
    ctx.roundRect(labelW, y, barAreaW, barH, 3);
    ctx.fill();

    // Bar fill
    if (barW > 0) {
      const grad = ctx.createLinearGradient(labelW, 0, labelW + barAreaW, 0);
      grad.addColorStop(0, colour);
      grad.addColorStop(1, hex2rgba(colour, 0.5));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(labelW, y, barW, barH, 3);
      ctx.fill();
    }

    // Count label
    ctx.fillStyle = '#e2e8f0';
    ctx.font      = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(count, labelW + barW + 4, y + barH / 2 + 4);
  });
}

// ─── Sparkline ────────────────────────────────────────────────────────────────

/**
 * Rolling line chart showing risk score history.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {number[]}          values   0.0–1.0 values, newest last
 */
export function drawSparkline(canvas, values) {
  const { ctx, w, h } = setupHiDPI(canvas);

  ctx.clearRect(0, 0, w, h);

  if (!values || values.length < 2) {
    ctx.fillStyle = '#475569';
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Collecting data…', w / 2, h / 2);
    return;
  }

  const pad  = 4;
  const areaW = w - pad * 2;
  const areaH = h - pad * 2;

  const xStep = areaW / (values.length - 1);

  // Colour based on latest risk
  const latest = values[values.length - 1];
  const colour = latest >= 0.9 ? '#ef4444'
    : latest >= 0.7            ? '#f97316'
    : latest >= 0.5            ? '#eab308'
    : '#22c55e';

  const points = values.map((v, i) => ({
    x: pad + i * xStep,
    y: pad + areaH * (1 - v),
  }));

  // Gradient fill under the line
  const grad = ctx.createLinearGradient(0, pad, 0, pad + areaH);
  grad.addColorStop(0, hex2rgba(colour, 0.35));
  grad.addColorStop(1, hex2rgba(colour, 0));
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(points[0].x, pad + areaH);
  points.forEach(p => ctx.lineTo(p.x, p.y));
  ctx.lineTo(points[points.length - 1].x, pad + areaH);
  ctx.closePath();
  ctx.fill();

  // Line
  ctx.strokeStyle = colour;
  ctx.lineWidth   = 2;
  ctx.lineJoin    = 'round';
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.stroke();

  // Latest value dot
  const last = points[points.length - 1];
  ctx.beginPath();
  ctx.arc(last.x, last.y, 3.5, 0, Math.PI * 2);
  ctx.fillStyle   = colour;
  ctx.fill();
  ctx.strokeStyle = '#090d13';
  ctx.lineWidth   = 1.5;
  ctx.stroke();

  // Latest value label
  ctx.fillStyle = colour;
  ctx.font      = '10px JetBrains Mono, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(latest.toFixed(2), w - pad, pad + 10);
}
