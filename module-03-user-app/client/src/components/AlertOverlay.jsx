import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { alertTypeColor, alertTypeIcon, formatDistance } from '../utils/formatters.js';
import './AlertOverlay.css';

export default function AlertOverlay() {
  const { state, actions } = useApp();
  const alert = state.activeAlert;

  // Auto-dismiss after 30s
  useEffect(() => {
    if (!alert) return;
    const t = setTimeout(() => actions.dismissAlert(), 30000);
    return () => clearTimeout(t);
  }, [alert, actions]);

  if (!alert) return null;

  const type     = alert.alert_type || alert.type || 'ALERT';
  const isCrit   = type.toUpperCase().includes('COLLISION');
  const isAmb    = type.toUpperCase().includes('AMBULANCE');
  const isAggr   = type.toUpperCase().includes('AGGRESSIVE');

  const color    = alertTypeColor(type);
  const iconName = alertTypeIcon(type);
  const vehicle  = alert.vehicle_id_a || alert.threat_vehicle || alert.vehicle_id;
  const dist     = alert.distance != null ? formatDistance(alert.distance) : null;

  // Handle swipe down to dismiss
  let startY = 0;
  const handleTouchStart = (e) => { startY = e.touches[0].clientY; };
  const handleTouchEnd = (e) => {
    if (e.changedTouches[0].clientY - startY > 50) actions.dismissAlert();
  };

  return (
    <div className={`alert-overlay ${isCrit ? 'alert-overlay--critical' : 'alert-overlay--warning'}`}>
      <div 
        className="alert-overlay-card" 
        style={{ '--alert-color': color }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="alert-overlay-header">
          <span className="icon" style={{ fontSize: 32, color }}>{iconName}</span>
          <h2 style={{ color }}>{type.replace(/_/g, ' ')}</h2>
        </div>

        <p className="alert-overlay-msg">{alert.message}</p>

        {(vehicle || dist) && (
          <div className="alert-overlay-meta">
            {vehicle && <div>Threat ID: <strong>{vehicle}</strong></div>}
            {dist && <div>Distance: <strong>{dist}</strong></div>}
            {alert.ttc != null && <div>TTC: <strong>{alert.ttc.toFixed(1)}s</strong></div>}
          </div>
        )}

        <button className="btn btn-full" style={{ background: color, color: '#000', marginTop: 24 }} onClick={() => actions.dismissAlert()}>
          DISMISS (Swipe Down)
        </button>
      </div>
    </div>
  );
}
