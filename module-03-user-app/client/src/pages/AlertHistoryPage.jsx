import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext.jsx';
import AlertCard from '../components/AlertCard.jsx';
import { alertTypeLabel } from '../utils/formatters.js';

const TABS = [
  { id: 'recent',    label: 'Recent',    icon: 'schedule'        },
  { id: 'critical',  label: 'Critical',  icon: 'gpp_bad'         },
  { id: 'collision', label: 'Collision', icon: 'warning'         },
  { id: 'emergency', label: 'Emergency', icon: 'emergency'       },
  { id: 'all',       label: 'All',       icon: 'notifications'   },
];

/**
 * AlertHistoryPage — Matches Stitch "Alert History" + "Alert History - All"
 */
export default function AlertHistoryPage() {
  const { state } = useApp();
  const [activeTab, setActiveTab] = useState('recent');
  const [search,    setSearch]    = useState('');

  const filtered = useMemo(() => {
    // 1. Copy and sort everything chronologically (newest first)
    let list = [...(state.alerts || [])].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    if (activeTab === 'recent') {
      list = list.slice(0, 20);
    } else if (activeTab === 'critical') {
      list = list.filter(a => {
        const sev = (a.severity || '').toLowerCase();
        const ttc = a.ttc ?? a.ttc_seconds ?? 99;
        return sev === 'high' || sev === 'critical' || ttc <= 5;
      });
      // 2. For the critical tab, explicitly bubble the most dangerous threats to the very top
      list.sort((a, b) => {
        const sevA = (a.severity || '').toLowerCase();
        const sevB = (b.severity || '').toLowerCase();
        const isCritA = sevA === 'critical' || sevA === 'high';
        const isCritB = sevB === 'critical' || sevB === 'high';
        
        if (isCritA && !isCritB) return -1;
        if (!isCritA && isCritB) return 1;
        
        const ttcA = a.ttc ?? a.ttc_seconds ?? 999;
        const ttcB = b.ttc ?? b.ttc_seconds ?? 999;
        return ttcA - ttcB; // Lowest TTC first
      });
    } else if (activeTab === 'collision') {
      list = list.filter(a => {
        const t = (a.type || a.alert_type || '').toLowerCase();
        return t.includes('collision') || t.includes('head_on');
      });
    } else if (activeTab === 'emergency') {
      list = list.filter(a => {
        const t = (a.type || a.alert_type || '').toLowerCase();
        return t.includes('ambulance') || t.includes('emergency') || t.includes('lane') || t.includes('aggressive');
      });
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(a =>
        alertTypeLabel(a).toLowerCase().includes(q) ||
        (a.target_vehicle_id || '').toLowerCase().includes(q) ||
        (a.details || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [state.alerts, activeTab, search]);

  // Summary stats
  const safeAlerts = state.alerts || [];
  const collisionCount = safeAlerts.filter(a => (a.type || '').includes('collision')).length;
  const emergencyCount = safeAlerts.filter(a => {
    const t = (a.type || '').toLowerCase();
    return t.includes('ambulance') || t.includes('emergency');
  }).length;
  const laneCount = state.alerts.filter(a => (a.type || '').includes('lane')).length;

  return (
    <div style={styles.page}>
      {/* Page header */}
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Alert History</h1>
          <p style={styles.subtitle}>{safeAlerts.length} total alerts logged</p>
        </div>
        <div style={styles.headerBadge}>
          <span className="icon icon-cyan" style={{ fontSize: 20 }}>notifications_active</span>
        </div>
      </div>

      {/* Summary stat row */}
      <div style={styles.statRow}>
        <StatChip icon="warning"    label="Collision"  count={collisionCount} color="var(--alert-critical)" />
        <StatChip icon="emergency"  label="Emergency"  count={emergencyCount} color="var(--alert-warning)"  />
        <StatChip icon="merge_type" label="Lane"       count={laneCount}      color="var(--primary)"        />
        <StatChip icon="notifications" label="Total"   count={safeAlerts.length} color="var(--on-surface-variant)" />
      </div>

      {/* Search bar */}
      <div style={styles.searchRow}>
        <span className="icon" style={{ fontSize: 18, color: 'var(--outline)', position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}>
          search
        </span>
        <input
          type="search"
          placeholder="Search alerts…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={styles.searchInput}
          id="alert-search"
          aria-label="Search alerts"
        />
      </div>

      {/* Tab bar */}
      <div style={styles.tabBar} role="tablist">
        {TABS.map(tab => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              ...styles.tab,
              ...(activeTab === tab.id ? styles.tabActive : {}),
            }}
            id={`tab-${tab.id}`}
          >
            <span className="icon" style={{ fontSize: 14 }}>{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Alert list */}
      <div style={styles.list} role="tabpanel">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <span className="icon">notifications_off</span>
            <p>No alerts {search ? 'matching your search' : 'in this category'}</p>
            {!search && <p style={{ fontSize: 12, opacity: 0.6 }}>Run a simulation to generate alerts</p>}
          </div>
        ) : (
          filtered.map((alert, i) => (
            <AlertCard
              key={alert._receivedAt ?? i}
              alert={alert}
              compact={filtered.length > 15}
            />
          ))
        )}
      </div>
    </div>
  );
}

function StatChip({ icon, label, count, color }) {
  return (
    <div style={{ ...styles.statChip, borderColor: `${color}30` }}>
      <span className="icon" style={{ fontSize: 16, color }}>{icon}</span>
      <div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, color: 'var(--on-surface)', lineHeight: 1 }}>
          {count}
        </div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 9, fontWeight: 700, color: 'var(--outline)', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 2 }}>
          {label}
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    display:       'flex',
    flexDirection: 'column',
    padding:       '0 20px 80px',
    gap:           14,
    minHeight:     '100%',
  },
  header: {
    display:        'flex',
    alignItems:     'flex-start',
    justifyContent: 'space-between',
    paddingTop:     20,
    paddingBottom:  4,
  },
  title: {
    fontFamily: 'var(--font-display)',
    fontSize:   24,
    fontWeight: 700,
    color:      'var(--on-surface)',
    margin:     0,
  },
  subtitle: {
    fontFamily: 'var(--font-body)',
    fontSize:   13,
    color:      'var(--on-surface-variant)',
    marginTop:  3,
  },
  headerBadge: {
    width:          44,
    height:         44,
    borderRadius:   12,
    background:     'var(--surface-container)',
    border:         '1px solid var(--outline-variant)',
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
  },
  statRow: {
    display:  'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap:      8,
  },
  statChip: {
    display:     'flex',
    alignItems:  'center',
    gap:         8,
    padding:     '10px 10px',
    borderRadius: 10,
    background:  'var(--surface-container)',
    border:      '1px solid',
  },
  searchRow: {
    position: 'relative',
  },
  searchInput: {
    width:       '100%',
    height:      44,
    padding:     '0 12px 0 40px',
    background:  'var(--surface-container)',
    border:      '1px solid var(--outline-variant)',
    borderRadius: 10,
    color:       'var(--on-surface)',
    fontFamily:  'var(--font-body)',
    fontSize:    14,
    outline:     'none',
  },
  tabBar: {
    display:       'flex',
    gap:           4,
    overflowX:     'auto',
    paddingBottom: 2,
  },
  tab: {
    display:       'flex',
    alignItems:    'center',
    gap:           5,
    padding:       '8px 14px',
    borderRadius:  999,
    border:        '1px solid var(--outline-variant)',
    background:    'var(--surface-container)',
    color:         'var(--on-surface-variant)',
    fontFamily:    'var(--font-body)',
    fontSize:      12,
    fontWeight:    600,
    cursor:        'pointer',
    whiteSpace:    'nowrap',
    letterSpacing: '0.03em',
    transition:    'all 200ms ease',
  },
  tabActive: {
    background:  'rgba(0,212,232,0.12)',
    borderColor: 'rgba(0,212,232,0.4)',
    color:       'var(--primary)',
  },
  list: {
    display:       'flex',
    flexDirection: 'column',
    gap:           8,
  },
};
