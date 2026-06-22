import React from 'react';
import { NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';

const NAV_ITEMS = [
  { to: '/hud',      icon: 'speed',         label: 'HUD'      },
  { to: '/alerts',   icon: 'notifications', label: 'Alerts'   },
  { to: '/logs',     icon: 'route',         label: 'Logs'     },
  { to: '/settings', icon: 'settings',      label: 'Settings' },
  { to: '/profile',  icon: 'person',        label: 'Profile'  },
];

/**
 * BottomNav / SideNav
 *
 * Mobile  (< 768px) → fixed bottom bar
 * Desktop (≥ 768px) → left sidebar, full height, vertical items
 *
 * Layout, positioning, alignments, and active/hover states are styled 
 * exclusively using production-grade CSS rules in index.css.
 */
export default function BottomNav() {
  const { state } = useApp();
  const unreadAlerts = state.alerts.filter(a => !a._read).length;

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {/* Logo mark — desktop only */}
      <div className="nav-logo">
        <img
          src="/assets/logo.png.jpg"
          alt="V2X Shield"
          className="logo-img"
        />
        <span className="logo-text">V2X SHIELD</span>
      </div>

      <div className="nav-items-wrapper">
        {NAV_ITEMS.map(({ to, icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            aria-label={label}
            id={`nav-${label.toLowerCase()}`}
          >
            {({ isActive }) => (
              <>
                <div className="nav-item-icon-wrapper">
                  <span className={`icon nav-item-icon ${isActive ? 'active' : ''}`}>
                    {icon}
                  </span>
                  {/* Unread badge on alerts */}
                  {to === '/alerts' && unreadAlerts > 0 && (
                    <span className="nav-item-badge">
                      {unreadAlerts > 9 ? '9+' : unreadAlerts}
                    </span>
                  )}
                </div>
                <span className={`nav-item-label ${isActive ? 'active' : ''}`}>
                  {label}
                </span>
                {isActive && <div className="nav-item-active-bar" />}
              </>
            )}
          </NavLink>
        ))}
      </div>

      {/* Connection status at bottom of sidebar — desktop only */}
      <div className="nav-status">
        <div className="status-dot" style={{
          background: state.wsStatus === 'connected' ? '#61de8a' : state.wsStatus === 'connecting' ? '#feb300' : '#ff6b6b',
          boxShadow: `0 0 6px ${state.wsStatus === 'connected' ? '#61de8a' : state.wsStatus === 'connecting' ? '#feb300' : '#ff6b6b'}`,
        }} />
        <span className="status-text">
          {state.wsStatus === 'connected' ? 'Live' : state.wsStatus === 'connecting' ? 'Reconnecting' : 'Offline'}
        </span>
      </div>
    </nav>
  );
}
