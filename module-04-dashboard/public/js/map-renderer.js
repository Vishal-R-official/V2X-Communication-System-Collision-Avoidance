/**
 * map-renderer.js
 *
 * Manages the Leaflet map:
 *   - Renders vehicle markers with heading arrows
 *   - Shows vehicle trails (last N positions)
 *   - Renders alert zones (circles) when risk alerts arrive
 *   - Popups with live telemetry on marker click
 */

const TRAIL_LENGTH    = 12;
const ALERT_ZONE_TTL  = 8000;   // ms before alert circle disappears

// One colour per vehicle slot (cycles if > 8 vehicles)
const VEHICLE_COLOURS = [
  '#3b82f6', '#a855f7', '#10b981', '#f59e0b',
  '#ec4899', '#06b6d4', '#f97316', '#84cc16',
];

export class MapRenderer {
  /**
   * @param {string} containerId  DOM id of the map div
   */
  constructor(containerId) {
    this._map         = null;
    this._markers     = new Map();   // vehicleId → { marker, colour }
    this._trails      = new Map();   // vehicleId → Polyline
    this._trailData   = new Map();   // vehicleId → LatLng[]
    this._alertZones  = [];          // { circle, timer }
    this._showTrails  = true;
    this._showZones   = true;
    this._colourIndex = 0;
    this._colourMap   = new Map();   // vehicleId → colour
    this._containerId = containerId;
    this._initialised = false;
  }

  /** Call once — boots Leaflet */
  init() {
    this._map = L.map(this._containerId, {
      center:       [28.6315, 77.2167],   // Connaught Place, New Delhi (default)
      zoom:         16,
      zoomControl:  true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(this._map);

    this._initialised = true;
  }

  /**
   * Update or create a vehicle marker from a telemetry payload.
   * @param {object} payload  validated telemetry object from MQTT
   */
  updateVehicle(payload) {
    if (!this._initialised) return;

    const { vehicle_id, location, speed, heading } = payload;
    if (!location?.lat || !location?.lon) return;

    const colour = this._getColour(vehicle_id);
    const latlng = [location.lat, location.lon];

    // ── Trail ──────────────────────────────────────────────────────
    if (!this._trailData.has(vehicle_id)) {
      this._trailData.set(vehicle_id, []);
    }
    const trail = this._trailData.get(vehicle_id);
    trail.push(latlng);
    if (trail.length > TRAIL_LENGTH) trail.shift();

    if (this._showTrails) {
      if (this._trails.has(vehicle_id)) {
        this._trails.get(vehicle_id).setLatLngs(trail);
      } else {
        const pl = L.polyline(trail, {
          color: colour, weight: 2, opacity: 0.5, dashArray: '4 4',
        }).addTo(this._map);
        this._trails.set(vehicle_id, pl);
      }
    }

    // ── Marker ─────────────────────────────────────────────────────
    const icon = this._buildIcon(vehicle_id, heading, colour);

    if (this._markers.has(vehicle_id)) {
      const { marker } = this._markers.get(vehicle_id);
      marker.setLatLng(latlng);
      marker.setIcon(icon);
      // Refresh popup content if open
      if (marker.isPopupOpen()) {
        marker.setPopupContent(this._popupHtml(payload));
      }
    } else {
      const marker = L.marker(latlng, { icon })
        .bindPopup(this._popupHtml(payload), { maxWidth: 220 })
        .addTo(this._map);
      this._markers.set(vehicle_id, { marker, colour });
    }

    // Auto-pan only if this is the first vehicle appearing
    if (this._markers.size === 1) {
      this._map.setView(latlng, 16);
    }
  }

  /**
   * Drop an alert zone circle at the hazard location.
   * @param {object} alertPayload  from Module 02 alert-manager
   */
  showAlertZone(alertPayload) {
    if (!this._initialised || !this._showZones) return;
    const loc = alertPayload.location;
    if (!loc?.lat || !loc?.lon) return;

    const colour = alertPayload.severity === 'critical' ? '#ef4444'
      : alertPayload.severity === 'high'     ? '#f97316'
      : alertPayload.severity === 'medium'   ? '#eab308'
      : '#22c55e';

    const circle = L.circle([loc.lat, loc.lon], {
      radius:      40,
      color:       colour,
      fillColor:   colour,
      fillOpacity: 0.15,
      weight:      2,
      dashArray:   '6 4',
    }).addTo(this._map);

    const timer = setTimeout(() => {
      this._map.removeLayer(circle);
      this._alertZones = this._alertZones.filter(z => z.circle !== circle);
    }, ALERT_ZONE_TTL);

    this._alertZones.push({ circle, timer });
  }

  /** Re-center map on all known vehicles */
  centerOnVehicles() {
    if (!this._initialised || this._markers.size === 0) return;
    const latlngs = [...this._markers.values()].map(({ marker }) => marker.getLatLng());
    this._map.fitBounds(L.latLngBounds(latlngs), { padding: [40, 40], maxZoom: 17 });
  }

  toggleTrails() {
    this._showTrails = !this._showTrails;
    if (!this._showTrails) {
      this._trails.forEach(pl => this._map.removeLayer(pl));
      this._trails.clear();
    } else {
      // Rebuild from cached data
      this._trailData.forEach((pts, id) => {
        const colour = this._getColour(id);
        const pl = L.polyline(pts, { color: colour, weight: 2, opacity: 0.5, dashArray: '4 4' }).addTo(this._map);
        this._trails.set(id, pl);
      });
    }
    return this._showTrails;
  }

  toggleAlertZones() {
    this._showZones = !this._showZones;
    if (!this._showZones) {
      this._alertZones.forEach(({ circle, timer }) => {
        clearTimeout(timer);
        this._map.removeLayer(circle);
      });
      this._alertZones = [];
    }
    return this._showZones;
  }

  // ─── Private ────────────────────────────────────────────────────────

  _getColour(vehicleId) {
    if (!this._colourMap.has(vehicleId)) {
      this._colourMap.set(vehicleId, VEHICLE_COLOURS[this._colourIndex % VEHICLE_COLOURS.length]);
      this._colourIndex++;
    }
    return this._colourMap.get(vehicleId);
  }

  _buildIcon(vehicleId, heading, colour) {
    const deg = (heading || 0).toFixed(0);
    const html = `
      <div class="vehicle-marker">
        <div class="vehicle-marker__arrow" style="
          transform: rotate(${deg}deg);
          border-bottom-color: ${colour};
          filter: drop-shadow(0 0 6px ${colour});
        "></div>
        <div class="vehicle-marker__label" style="color:${colour}; border-color:${colour}40">
          ${vehicleId}
        </div>
      </div>`;

    return L.divIcon({
      className: '',
      html,
      iconSize:   [50, 50],
      iconAnchor: [25, 18],
    });
  }

  _popupHtml(p) {
    const spd  = (p.speed  ?? 0).toFixed(1);
    const hdg  = (p.heading ?? 0).toFixed(1);
    const lat  = p.location?.lat?.toFixed(5) ?? '—';
    const lon  = p.location?.lon?.toFixed(5) ?? '—';
    const ts   = p.timestamp ? new Date(p.timestamp).toLocaleTimeString() : '—';
    return `
      <div class="popup-title">${p.vehicle_id}</div>
      <div class="popup-row"><span class="popup-row__key">Speed</span><span class="popup-row__val">${spd} km/h</span></div>
      <div class="popup-row"><span class="popup-row__key">Heading</span><span class="popup-row__val">${hdg}°</span></div>
      <div class="popup-row"><span class="popup-row__key">Lat</span><span class="popup-row__val">${lat}</span></div>
      <div class="popup-row"><span class="popup-row__key">Lon</span><span class="popup-row__val">${lon}</span></div>
      <div class="popup-row"><span class="popup-row__key">Updated</span><span class="popup-row__val">${ts}</span></div>
    `;
  }
}
