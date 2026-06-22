import React, { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';
import { formatDate, formatDistance, formatDuration } from '../utils/formatters.js';

export default function ProfilePage() {
  const { state, actions } = useApp();
  const { user, stats, sessions, alerts } = state;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [regOpen, setRegOpen] = useState(false);
  const [regId, setRegId] = useState('');
  const [regName, setRegName] = useState('');
  const [regType, setRegType] = useState('car');
  const [regStatus, setRegStatus] = useState(null);

  const initials = (user?.name || user?.vehicleId || 'V2X')
    .split(/[\s_-]+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

  const totalDist = sessions.reduce((s, x) => s + (x.distance || 0), 0);
  const totalDur  = sessions.reduce((s, x) => s + (x.duration || 0), 0);
  const totalAlerts = alerts.length + (stats?.totalAlerts || 0);

  // Fake Safety Score based on alerts / distance
  const scoreRaw = 100 - (totalAlerts * 2.5);
  const safetyScore = Math.max(0, Math.min(100, Math.round(scoreRaw)));
  const scoreColor = safetyScore > 85 ? '#00D4E8' : safetyScore > 60 ? '#FF8C00' : '#FF4B4B';

  async function handleRegister(e) {
    e.preventDefault();
    if (!regId) return;
    try {
      const res  = await fetch('/api/vehicles/register', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ vehicle_id: regId.toUpperCase(), name: regName || regId, type: regType }),
      });
      const data = await res.json();
      if (!res.ok) { setRegStatus({ ok: false, msg: data.error }); return; }
      actions.login({ vehicleId: data.vehicle_id, name: regName || data.vehicle_id, type: regType }, data.token);
      setRegOpen(false);
      setRegStatus({ ok: true, msg: `Registered as ${data.vehicle_id}` });
      setTimeout(() => setRegStatus(null), 3000);
    } catch (err) {
      setRegStatus({ ok: false, msg: err.message });
    }
  }

  return (
    <div style={S.page}>
      {/* Header */}
      <div style={S.header}>
        <h1 style={S.title}>Profile</h1>
        <button onClick={() => setEditing(v => !v)} style={S.editBtn} id="btn-edit-profile" aria-label="Edit profile">
          <span className="icon" style={{ fontSize: 18 }}>{editing ? 'close' : 'edit'}</span>
        </button>
      </div>

      {/* Avatar card */}
      <div style={S.avatarCard}>
        <div style={{ position: 'relative' }}>
          <div style={S.avatar}>{initials}</div>
          {safetyScore >= 90 && (
            <div style={S.proBadge}>PRO</div>
          )}
        </div>
        <div style={{ flex: 1 }}>
          {editing ? (
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              onBlur={() => { if (user) actions.login({ ...user, name }, state.token); setEditing(false); }}
              style={S.nameInput}
              placeholder="Enter display name"
              autoFocus
              id="profile-name-input"
              aria-label="Display name"
            />
          ) : (
            <div style={S.profileName}>{user?.name || 'Anonymous Driver'}</div>
          )}
          <div style={S.vehicleId}>
            {user ? user.vehicleId : 'Unregistered Device'}
          </div>
          {user && (
            <div style={S.vehicleType}>
              <span className="icon" style={{ fontSize: 14, color: 'var(--primary)' }}>
                {user.type === 'ambulance' ? 'emergency' : user.type === 'truck' ? 'local_shipping' : 'directions_car'}
              </span>
              {(user.type || 'car').toUpperCase()}
            </div>
          )}
        </div>
        {user ? (
          <span className={`pill pill-connected`}>
            <span className="pill-dot" />
            ONLINE
          </span>
        ) : (
          <span className="pill pill-offline">
            <span className="pill-dot" />
            GUEST
          </span>
        )}
      </div>

      {/* Safety Score Banner */}
      <div style={{ ...S.scoreBanner, borderColor: `${scoreColor}44`, background: `linear-gradient(90deg, rgba(255,255,255,0.03), ${scoreColor}11)` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ position: 'relative', width: 50, height: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="50" height="50" style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
              <circle cx="25" cy="25" r="22" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
              <circle cx="25" cy="25" r="22" fill="none" stroke={scoreColor} strokeWidth="4" strokeDasharray="138" strokeDashoffset={138 - (138 * safetyScore) / 100} style={{ transition: 'stroke-dashoffset 1s ease-out' }} />
            </svg>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, color: '#fff' }}>{safetyScore}</div>
          </div>
          <div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: scoreColor, textTransform: 'uppercase' }}>
              Safety Score
            </div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              {safetyScore > 85 ? 'Excellent driving record' : safetyScore > 60 ? 'Moderate risk profile' : 'High risk driver'}
            </div>
          </div>
        </div>
      </div>

      {/* Stats grid */}
      <div style={S.statsGrid}>
        <StatBox icon="route"          label="Trips"       value={sessions.length}           />
        <StatBox icon="straighten"     label="Distance"    value={formatDistance(totalDist)}  />
        <StatBox icon="timer"          label="Drive Time"  value={formatDuration(totalDur)}   />
        <StatBox icon="notifications"  label="Alerts"      value={totalAlerts}              />
      </div>

      {/* Achievements */}
      <div style={S.section}>
        <div className="section-label">ACHIEVEMENTS</div>
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
          <AchievementCard icon="shield" title="Safe Driver" desc="Score > 90" active={safetyScore >= 90} />
          <AchievementCard icon="stars" title="Early Adopter" desc="Joined V2X Beta" active={true} />
          <AchievementCard icon="explore" title="Road Warrior" desc="1000+ km driven" active={totalDist >= 1000} />
        </div>
      </div>

      {/* Theme Switcher */}
      <div style={S.section}>
        <div className="section-label">INTERFACE THEME</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <ThemeCard 
            id="cyan" 
            name="V2X Default" 
            color="#00D4E8" 
            active={state.settings?.theme === 'cyan'} 
            onClick={() => actions.updateSettings({ theme: 'cyan' })} 
          />
          <ThemeCard 
            id="amber" 
            name="Stealth Amber" 
            color="#ffb300" 
            active={state.settings?.theme === 'amber'} 
            onClick={() => actions.updateSettings({ theme: 'amber' })} 
          />
          <ThemeCard 
            id="mint" 
            name="Neon Mint" 
            color="#00ffa4" 
            active={state.settings?.theme === 'mint'} 
            onClick={() => actions.updateSettings({ theme: 'mint' })} 
          />
        </div>
      </div>

      {/* Register / switch vehicle */}
      <div style={S.section}>
        <div className="section-label">VEHICLE CONFIGURATION</div>
        <div style={S.sectionCard}>
          {!regOpen ? (
            <button
              onClick={() => setRegOpen(true)}
              style={S.registerBtn}
              id="btn-register-vehicle"
            >
              <span className="icon" style={{ fontSize: 18 }}>add_circle</span>
              {user ? 'Switch Vehicle Identity' : 'Register New Vehicle'}
            </button>
          ) : (
            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                value={regId}
                onChange={e => setRegId(e.target.value.toUpperCase())}
                placeholder="VEHICLE ID (e.g. MY_CAR)"
                maxLength={16}
                style={S.formInput}
                id="reg-vehicle-id"
                aria-label="Vehicle ID"
                required
              />
              <input
                value={regName}
                onChange={e => setRegName(e.target.value)}
                placeholder="Display name (optional)"
                style={S.formInput}
                id="reg-display-name"
                aria-label="Display name"
              />
              <select
                value={regType}
                onChange={e => setRegType(e.target.value)}
                style={S.formInput}
                id="reg-vehicle-type"
                aria-label="Vehicle type"
              >
                <option value="car">🚗 Car</option>
                <option value="truck">🚛 Truck</option>
                <option value="motorcycle">🏍️ Motorcycle</option>
                <option value="ambulance">🚑 Ambulance</option>
                <option value="bus">🚌 Bus</option>
              </select>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" style={S.submitBtn} id="reg-submit">REGISTER</button>
                <button type="button" onClick={() => setRegOpen(false)} style={S.cancelBtn} id="reg-cancel">CANCEL</button>
              </div>
            </form>
          )}
          {regStatus && (
            <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, background: regStatus.ok ? 'rgba(39,174,96,0.1)' : 'rgba(192,57,43,0.1)', color: regStatus.ok ? 'var(--secondary)' : 'var(--error)', fontSize: 12, fontWeight: 600 }}>
              {regStatus.msg}
            </div>
          )}
        </div>
      </div>

      {/* Logout */}
      {user && (
        <button
          onClick={actions.logout}
          style={S.logoutBtn}
          id="btn-logout"
          aria-label="Logout"
        >
          <span className="icon" style={{ fontSize: 18 }}>logout</span>
          END SESSION
        </button>
      )}

      <div style={{ height: 24 }} />
    </div>
  );
}

function StatBox({ icon, label, value }) {
  return (
    <div style={{ background: 'var(--surface-container)', borderRadius: 12, border: '1px solid var(--outline-variant)', padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'rgba(0,212,232,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="icon" style={{ fontSize: 18, color: 'var(--primary)' }}>{icon}</span>
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, color: 'var(--on-surface)', lineHeight: 1 }}>{value}</div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 10, fontWeight: 700, color: 'var(--outline)', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: 4 }}>{label}</div>
      </div>
    </div>
  );
}

function AchievementCard({ icon, title, desc, active }) {
  return (
    <div style={{
      minWidth: 120,
      background: active ? 'var(--surface-container-high)' : 'var(--surface-container)',
      border: `1px solid ${active ? 'var(--primary-container)' : 'var(--outline-variant)'}`,
      borderRadius: 12,
      padding: '14px 12px',
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      opacity: active ? 1 : 0.5,
    }}>
      <span className="icon" style={{ fontSize: 24, color: active ? '#FFD700' : 'var(--outline)' }}>{icon}</span>
      <div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, color: 'var(--on-surface)' }}>{title}</div>
        <div style={{ fontFamily: 'var(--font-body)', fontSize: 10, color: 'var(--on-surface-variant)', marginTop: 2 }}>{desc}</div>
      </div>
    </div>
  );
}

function ThemeCard({ name, color, active, onClick }) {
  return (
    <button 
      onClick={onClick}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        padding: '16px 8px',
        background: active ? 'var(--surface-container-high)' : 'var(--surface-container)',
        border: `1.5px solid ${active ? color : 'var(--outline-variant)'}`,
        borderRadius: 12,
        cursor: 'pointer',
        transition: 'all 200ms ease'
      }}
    >
      <div style={{ width: 24, height: 24, borderRadius: '50%', background: color, border: '2px solid rgba(255,255,255,0.1)', boxShadow: active ? `0 0 12px ${color}80` : 'none' }} />
      <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 700, color: active ? 'var(--on-surface)' : 'var(--on-surface-variant)', textAlign: 'center' }}>{name}</div>
    </button>
  );
}

const S = {
  page:        { display: 'flex', flexDirection: 'column', padding: '0 20px', gap: 20, minHeight: '100%' },
  header:      { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 20 },
  title:       { fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, color: 'var(--on-surface)', margin: 0, letterSpacing: '-0.02em' },
  editBtn:     { width: 44, height: 44, borderRadius: 12, border: '1px solid var(--outline-variant)', background: 'var(--surface-container)', color: 'var(--on-surface-variant)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  avatarCard:  { display: 'flex', alignItems: 'center', gap: 16, padding: '20px', borderRadius: 20, background: 'linear-gradient(145deg, var(--surface-container), var(--surface-container-high))', border: '1px solid var(--outline-variant)' },
  avatar:      { width: 68, height: 68, borderRadius: '50%', background: 'linear-gradient(135deg, var(--primary), var(--primary-container))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: '#041522', flexShrink: 0, border: '2px solid rgba(255,255,255,0.2)', boxShadow: '0 8px 24px rgba(0,212,232,0.2)' },
  proBadge:    { position: 'absolute', bottom: -4, left: '50%', transform: 'translateX(-50%)', background: '#FFD700', color: '#000', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 6, letterSpacing: '0.1em' },
  profileName: { fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, color: 'var(--on-surface)', letterSpacing: '-0.01em' },
  vehicleId:   { fontFamily: 'var(--font-display)', fontSize: 13, color: 'var(--primary)', marginTop: 4, letterSpacing: '0.04em' },
  vehicleType: { display: 'flex', alignItems: 'center', gap: 5, fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 700, color: 'var(--on-surface-variant)', marginTop: 6, letterSpacing: '0.05em' },
  nameInput:   { width: '100%', height: 36, padding: '0 10px', background: 'var(--surface-container-highest)', border: '1.5px solid var(--primary-container)', borderRadius: 8, color: 'var(--on-surface)', fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, outline: 'none' },
  scoreBanner: { borderRadius: 16, padding: '16px 20px', border: '1px solid var(--outline-variant)' },
  statsGrid:   { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 },
  section:     { display: 'flex', flexDirection: 'column', gap: 12 },
  sectionCard: { background: 'var(--surface-container)', borderRadius: 16, border: '1px solid var(--outline-variant)', padding: '16px' },
  registerBtn: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', padding: '0 16px', height: 50, borderRadius: 12, border: '1.5px solid var(--primary-container)', background: 'rgba(0,212,232,0.06)', color: 'var(--primary)', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.02em', transition: 'background 0.2s' },
  formInput:   { width: '100%', height: 48, padding: '0 14px', background: 'var(--surface-container-high)', border: '1.5px solid var(--outline-variant)', borderRadius: 10, color: 'var(--on-surface)', fontFamily: 'var(--font-body)', fontSize: 14, outline: 'none' },
  submitBtn:   { flex: 1, height: 44, borderRadius: 10, border: 'none', background: 'var(--primary-container)', color: '#041522', fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.05em' },
  cancelBtn:   { flex: 1, height: 44, borderRadius: 10, border: '1px solid var(--outline-variant)', background: 'transparent', color: 'var(--on-surface-variant)', fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 700, cursor: 'pointer' },
  logoutBtn:   { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', height: 50, borderRadius: 14, border: '1.5px solid rgba(255,75,75,0.3)', background: 'rgba(255,75,75,0.05)', color: 'var(--error)', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.05em' },
};
