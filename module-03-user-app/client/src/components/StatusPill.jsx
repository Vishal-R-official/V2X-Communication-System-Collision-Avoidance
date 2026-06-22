import React from 'react';

export default function StatusPill({ status, mqtt }) {
  if (status === 'connecting') {
    return (
      <div className="pill pill-connecting">
        <span className="spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
        CONNECTING
      </div>
    );
  }

  if (status === 'offline' || !mqtt) {
    return (
      <div className="pill pill-offline">
        <span className="icon" style={{ fontSize: 14 }}>wifi_off</span>
        OFFLINE
      </div>
    );
  }

  return (
    <div className="pill pill-connected">
      <span className="icon" style={{ fontSize: 14 }}>wifi</span>
      CONNECTED
    </div>
  );
}
