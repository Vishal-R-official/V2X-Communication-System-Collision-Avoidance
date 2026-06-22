import React, { useState } from 'react';
import { useApp } from '../context/AppContext.jsx';

export default function SettingsPage() {
  const { state, actions } = useApp();
  const { settings, user, stats } = state;
  const [cleared, setCleared] = useState(false);
  const [newContact, setNewContact] = useState('');

  const toggle = (key) => actions.updateSettings({ [key]: !settings[key] });

  const addContact = (e) => {
    e.preventDefault();
    if (!newContact.trim()) return;
    const current = settings.emergencyContacts || [];
    if (current.length >= 3) return; // Max 3
    actions.updateSettings({ emergencyContacts: [...current, newContact.trim()] });
    setNewContact('');
  };

  const removeContact = (index) => {
    const current = [...(settings.emergencyContacts || [])];
    current.splice(index, 1);
    actions.updateSettings({ emergencyContacts: current });
  };

  const clearCache = () => {
    try { localStorage.removeItem('v2x_sessions'); } catch {}
    setCleared(true);
    setTimeout(() => setCleared(false), 2500);
  };

  return (
    <div style={S.page}>
      <div style={S.header}>
        <h1 style={S.title}>Settings</h1>
        <span className="icon icon-cyan" style={{ fontSize: 24 }}>settings</span>
      </div>

      <Section label="SYSTEM STATUS">
        <InfoRow label="WebSocket"       value={state.wsStatus}                        color={state.wsStatus === 'connected' ? 'var(--secondary)' : 'var(--error)'} />
        <InfoRow label="MQTT Broker"     value={state.mqttConnected ? 'Connected' : 'Offline'} color={state.mqttConnected ? 'var(--secondary)' : 'var(--error)'} />
        <InfoRow label="Active Vehicles" value={stats?.activeVehicles ?? 0} />
        <InfoRow label="Total Alerts"    value={stats?.totalAlerts ?? 0} />
        {user && <InfoRow label="Vehicle ID" value={user.vehicleId} mono />}
      </Section>

      <Section label="ALERTS & NOTIFICATIONS">
        <ToggleRow id="mute" icon="notifications_off" label="Mute Alerts"   desc="Show small banner instead of popup"   checked={settings.muted}       onChange={() => toggle('muted')} />
        <ToggleRow id="snd"  icon="volume_up"         label="Sound Alerts"  desc="Audio tones for safety events"        checked={settings.sound}       onChange={() => toggle('sound')} />
        <ToggleRow id="vib"  icon="vibration"         label="Vibration"     desc="Haptic feedback on critical alerts"   checked={settings.vibration}   onChange={() => toggle('vibration')} />
      </Section>

      <Section label="EMERGENCY CONTACTS (SOS)">
        <div style={{ padding: '14px 16px' }}>
          <div style={{ marginBottom: 12 }}>
            <div style={S.rowLabel}>Emergency Contacts</div>
            <div style={S.rowDesc}>Notified automatically if a high-G crash is detected. Max 3.</div>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {(settings.emergencyContacts || []).map((contact, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--surface-container-high)', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--outline-variant)' }}>
                <span style={{ fontFamily: 'monospace', fontSize: 14, color: 'var(--on-surface)' }}>{contact}</span>
                <button onClick={() => removeContact(i)} style={{ background: 'none', border: 'none', color: 'var(--error)', cursor: 'pointer', display: 'flex' }}>
                  <span className="icon" style={{ fontSize: 18 }}>delete</span>
                </button>
              </div>
            ))}
            {(settings.emergencyContacts || []).length === 0 && (
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--outline)', fontStyle: 'italic', padding: '8px 0' }}>
                No contacts added yet.
              </div>
            )}
          </div>

          {(settings.emergencyContacts || []).length < 3 && (
            <form onSubmit={addContact} style={{ display: 'flex', gap: 8 }}>
              <input 
                type="tel"
                placeholder="Phone Number (e.g. +1 555-0100)"
                value={newContact}
                onChange={e => setNewContact(e.target.value)}
                style={{ flex: 1, background: 'var(--surface-container-highest)', border: '1px solid var(--outline-variant)', borderRadius: 8, padding: '10px 12px', color: 'var(--on-surface)', fontFamily: 'var(--font-body)', fontSize: 14, outline: 'none' }}
              />
              <button type="submit" disabled={!newContact.trim()} style={{ background: 'var(--primary)', color: '#000', border: 'none', borderRadius: 8, padding: '0 16px', fontFamily: 'var(--font-display)', fontWeight: 700, cursor: newContact.trim() ? 'pointer' : 'not-allowed', opacity: newContact.trim() ? 1 : 0.5 }}>
                ADD
              </button>
            </form>
          )}
        </div>
      </Section>

      <Section label="DISPLAY">
        <ToggleRow id="dim"  icon="brightness_low" label="Dim Display"  desc="Reduce brightness in dark mode"      checked={settings.dimDisplay}  onChange={() => toggle('dimDisplay')} />
        <ToggleRow id="priv" icon="lock"           label="Privacy Mode" desc="Hide vehicle ID from logs"           checked={settings.privacy}     onChange={() => toggle('privacy')} />
        
        <div style={{ ...S.row, borderBottom: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
            <div style={S.iconBox}>
              <span className="icon" style={{ fontSize: 18, color: 'var(--outline)' }}>style</span>
            </div>
            <div>
              <div style={S.rowLabel}>Notification Style</div>
              <div style={S.rowDesc}>Choose how muted alerts appear</div>
            </div>
          </div>
          <select 
            value={settings.notificationStyle || 'stealth'} 
            onChange={e => actions.updateSettings({ notificationStyle: e.target.value })}
            style={{
              background: 'var(--surface-container-highest)',
              color: 'var(--on-surface)',
              border: '1px solid var(--outline-variant)',
              borderRadius: 8,
              padding: '6px 10px',
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              outline: 'none',
              cursor: 'pointer'
            }}
          >
            <option value="stealth">Stealth HUD</option>
            <option value="primary">V2X Primary</option>
            <option value="minimal">Minimal Pill</option>
          </select>
        </div>
      </Section>

      {/* PRD-03 FR-05: Alert Sensitivity */}
      <Section label="ALERT SENSITIVITY">
        <div style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div style={S.rowLabel}>Filter Notifications</div>
              <div style={S.rowDesc}>Choose which alert tiers to receive</div>
            </div>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { id: 'minimal',  label: 'Minimal',  desc: 'Critical only (imminent collisions)' },
              { id: 'balanced', label: 'Balanced', desc: 'Critical + Warnings' },
              { id: 'maximum',  label: 'Maximum',  desc: 'All tiers including Advisories' }
            ].map(opt => (
              <label key={opt.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: settings.alertSensitivity === opt.id ? 'var(--surface-container-highest)' : 'transparent', border: `1px solid ${settings.alertSensitivity === opt.id ? 'var(--primary)' : 'var(--outline-variant)'}`, borderRadius: 8, cursor: 'pointer', transition: 'all 0.2s' }}>
                <input 
                  type="radio" 
                  name="sensitivity" 
                  value={opt.id} 
                  checked={settings.alertSensitivity === opt.id} 
                  onChange={(e) => actions.updateSettings({ alertSensitivity: e.target.value })} 
                  style={{ accentColor: 'var(--primary)' }} 
                />
                <div>
                  <div style={{ fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 700, color: settings.alertSensitivity === opt.id ? 'var(--primary)' : 'var(--on-surface)' }}>{opt.label}</div>
                  <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2 }}>{opt.desc}</div>
                </div>
              </label>
            ))}
          </div>
        </div>
      </Section>

      <Section label="DETECTION RANGE">
        <div style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <div>
              <div style={S.rowLabel}>V2X Alert Radius</div>
              <div style={S.rowDesc}>Distance to monitor for nearby vehicles</div>
            </div>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700, color: 'var(--primary)' }}>
              {settings.alertRadius}m
            </span>
          </div>
          <input
            type="range" min={100} max={2000} step={100}
            value={settings.alertRadius}
            onChange={e => actions.updateSettings({ alertRadius: +e.target.value })}
            style={{ width: '100%', accentColor: 'var(--primary-container)', cursor: 'pointer' }}
            id="slider-radius"
            aria-label="Alert radius"
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--outline)', marginTop: 4, fontWeight: 600 }}>
            <span>100m</span><span>1 km</span><span>2 km</span>
          </div>
        </div>
      </Section>

      <Section label="DATA MANAGEMENT">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px' }}>
          <div>
            <div style={S.rowLabel}>Clear Driving Logs</div>
            <div style={S.rowDesc}>Remove all saved trip history</div>
          </div>
          <button onClick={clearCache} style={S.clearBtn} id="btn-clear-cache">
            {cleared ? '✓ DONE' : 'CLEAR'}
          </button>
        </div>
      </Section>

      <Section label="ABOUT">
        <InfoRow label="Version"  value="2.0.0" />
        <InfoRow label="Protocol" value="MQTT + WebSocket" />
        <InfoRow label="Map"      value="Leaflet + CartoDB" />
      </Section>

      <div style={{ height: 24 }} />
    </div>
  );
}

function Section({ label, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      <div className="section-label">{label}</div>
      <div style={{ background: 'var(--surface-container)', borderRadius: 12, border: '1px solid var(--outline-variant)', overflow: 'hidden' }}>
        {children}
      </div>
    </div>
  );
}

function ToggleRow({ id, icon, label, desc, checked, onChange }) {
  return (
    <label htmlFor={id} style={{ ...S.row, cursor: 'pointer' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
        <div style={S.iconBox}>
          <span className="icon" style={{ fontSize: 18, color: checked ? 'var(--primary)' : 'var(--outline)' }}>{icon}</span>
        </div>
        <div>
          <div style={S.rowLabel}>{label}</div>
          <div style={S.rowDesc}>{desc}</div>
        </div>
      </div>
      <input type="checkbox" id={id} checked={checked} onChange={onChange} style={{ display: 'none' }} />
      <div style={{ position: 'relative', width: 52, height: 28, flexShrink: 0 }}>
        <div style={{ position: 'absolute', inset: 0, borderRadius: 999, background: checked ? 'var(--primary-container)' : 'var(--surface-container-highest)', border: `1px solid ${checked ? 'var(--primary)' : 'var(--outline-variant)'}`, transition: 'all 250ms ease' }} />
        <div style={{ position: 'absolute', top: 4, left: checked ? 28 : 4, width: 18, height: 18, borderRadius: '50%', background: checked ? 'var(--on-primary)' : 'var(--outline)', transition: 'left 250ms ease' }} />
      </div>
    </label>
  );
}

function InfoRow({ label, value, color, mono }) {
  return (
    <div style={S.row}>
      <span style={S.rowLabel}>{label}</span>
      <span style={{ fontFamily: mono ? 'monospace' : 'var(--font-display)', fontSize: 12, fontWeight: 700, color: color || 'var(--on-surface-variant)', letterSpacing: mono ? '0.05em' : 0 }}>
        {String(value)}
      </span>
    </div>
  );
}

const S = {
  page:     { display: 'flex', flexDirection: 'column', padding: '0 20px', gap: 16, minHeight: '100%' },
  header:   { display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 20, paddingBottom: 4 },
  title:    { fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'var(--on-surface)', margin: 0 },
  row:      { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid var(--outline-variant)', minHeight: 56, gap: 12 },
  rowLabel: { fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 600, color: 'var(--on-surface)' },
  rowDesc:  { fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 },
  iconBox:  { width: 36, height: 36, borderRadius: 10, background: 'var(--surface-container-high)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  clearBtn: { padding: '0 14px', height: 36, borderRadius: 8, border: '1px solid var(--outline-variant)', background: 'var(--surface-container-high)', color: 'var(--on-surface-variant)', fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.05em', flexShrink: 0 },
};
