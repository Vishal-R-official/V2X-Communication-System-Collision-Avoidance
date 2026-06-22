import React, { useEffect, useRef } from 'react';

/**
 * SpeedGauge — Circular SVG speedometer matching Stitch HUD design
 * Cockpit-style arc gauge with cyan primary color
 */
export default function SpeedGauge({ speed = 0, maxSpeed = 180, unit = 'km/h' }) {
  const safeSpeed = isNaN(speed) ? 0 : speed;
  const clampedSpeed = Math.min(Math.max(safeSpeed, 0), maxSpeed);
  const prevRef = useRef(safeSpeed);

  // Arc geometry
  const cx = 110, cy = 110, r = 90;
  const startAngle = -220;
  const endAngle   =  40;
  const totalAngle = endAngle - startAngle;
  const fraction   = clampedSpeed / maxSpeed;
  const valueAngle = startAngle + fraction * totalAngle;

  const toRad = (deg) => (deg * Math.PI) / 180;

  const arcPath = (from, to, inset = 0) => {
    const rad = r - inset;
    const x1 = cx + rad * Math.cos(toRad(from));
    const y1 = cy + rad * Math.sin(toRad(from));
    const x2 = cx + rad * Math.cos(toRad(to));
    const y2 = cy + rad * Math.sin(toRad(to));
    const large = to - from > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${rad} ${rad} 0 ${large} 1 ${x2} ${y2}`;
  };

  // Needle tip point
  const needleX = cx + (r - 18) * Math.cos(toRad(valueAngle));
  const needleY = cy + (r - 18) * Math.sin(toRad(valueAngle));

  // Tick marks
  const ticks = [];
  const tickCount = 12;
  for (let i = 0; i <= tickCount; i++) {
    const angle = startAngle + (i / tickCount) * totalAngle;
    const isMajor = i % 3 === 0;
    const innerR  = isMajor ? r - 22 : r - 14;
    const outerR  = r - 6;
    const x1 = cx + innerR * Math.cos(toRad(angle));
    const y1 = cy + innerR * Math.sin(toRad(angle));
    const x2 = cx + outerR * Math.cos(toRad(angle));
    const y2 = cy + outerR * Math.sin(toRad(angle));

    // Speed label for major ticks
    let label = null;
    if (isMajor) {
      const val = Math.round((i / tickCount) * maxSpeed);
      const lx = cx + (r - 34) * Math.cos(toRad(angle));
      const ly = cy + (r - 34) * Math.sin(toRad(angle));
      label = (
        <text
          key={`lbl-${i}`}
          x={lx} y={ly}
          textAnchor="middle"
          dominantBaseline="central"
          fill="var(--on-surface-variant)"
          fontSize="9"
          fontFamily="var(--font-display)"
          fontWeight="600"
        >
          {val}
        </text>
      );
    }

    ticks.push(
      <line
        key={`tick-${i}`}
        x1={x1} y1={y1} x2={x2} y2={y2}
        stroke={isMajor ? 'var(--outline)' : 'var(--outline-variant)'}
        strokeWidth={isMajor ? 2 : 1}
        strokeLinecap="round"
      />,
      label
    );
  }

  // Speed zone color
  const zoneColor = (() => {
    if (fraction > 0.85) return 'var(--alert-critical)';
    if (fraction > 0.65) return 'var(--alert-warning)';
    return 'var(--primary-container)';
  })();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <svg viewBox="0 0 220 200" width="220" height="200" aria-label={`Speed: ${speed} ${unit}`}>
        <defs>
          <linearGradient id="arcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%"   stopColor="var(--primary-dim)" />
            <stop offset="100%" stopColor={zoneColor} />
          </linearGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Background track arc */}
        <path
          d={arcPath(startAngle, endAngle)}
          fill="none"
          stroke="var(--surface-container-highest)"
          strokeWidth="12"
          strokeLinecap="round"
        />

        {/* Value arc */}
        {clampedSpeed > 0 && (
          <path
            d={arcPath(startAngle, valueAngle)}
            fill="none"
            stroke="url(#arcGrad)"
            strokeWidth="12"
            strokeLinecap="round"
            filter="url(#glow)"
            style={{ transition: 'all 300ms ease' }}
          />
        )}

        {/* Tick marks */}
        {ticks}

        {/* Needle dot */}
        <circle cx={needleX} cy={needleY} r="5" fill={zoneColor} filter="url(#glow)" />
        <line
          x1={cx} y1={cy}
          x2={needleX} y2={needleY}
          stroke={zoneColor}
          strokeWidth="2"
          strokeLinecap="round"
          style={{ transition: 'all 300ms ease' }}
        />

        {/* Center hub */}
        <circle cx={cx} cy={cy} r="8" fill="var(--surface-container-highest)" />
        <circle cx={cx} cy={cy} r="4" fill="var(--primary)" />

        {/* Speed number */}
        <text
          x={cx} y={cy + 28}
          textAnchor="middle"
          fill="var(--on-surface)"
          fontSize="38"
          fontFamily="var(--font-display)"
          fontWeight="700"
          letterSpacing="-1"
        >
          {Math.round(clampedSpeed)}
        </text>

        {/* Unit */}
        <text
          x={cx} y={cy + 46}
          textAnchor="middle"
          fill="var(--on-surface-variant)"
          fontSize="11"
          fontFamily="var(--font-body)"
          fontWeight="700"
          letterSpacing="3"
        >
          {unit.toUpperCase()}
        </text>

        {/* MAX label */}
        <text
          x={cx} y={cy + 60}
          textAnchor="middle"
          fill="var(--outline)"
          fontSize="9"
          fontFamily="var(--font-body)"
          fontWeight="500"
          letterSpacing="1"
        >
          MAX {maxSpeed}
        </text>
      </svg>
    </div>
  );
}
