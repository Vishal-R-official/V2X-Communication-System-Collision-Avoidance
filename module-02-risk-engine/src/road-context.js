'use strict';

/**
 * PRD-06: Map-Aware Risk Engine
 * Uses OpenStreetMap (Overpass API) to fetch road network context.
 * 
 * Intersection risk modifiers:
 * - open_road:   1.5  (High risk, unexpected)
 * - uncontrolled: 1.2  (Standard risk)
 * - stop_sign:   1.0  (Baseline)
 * - traffic_light: 0.6  (Controlled, lower risk)
 * - roundabout:  0.4  (Traffic flows continuously, glancing blows)
 */

const logger = require('./logger');

// Simple in-memory cache for grid cells (approx 50m x 50m)
const contextCache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Overpass API endpoint
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

/**
 * Snaps a lat/lon to a 50m grid cell string for caching.
 */
function getGridCell(lat, lon) {
  // 1 degree lat is ~111km. 0.0005 deg is ~55m.
  const precision = 0.0005;
  const gridLat = Math.round(lat / precision) * precision;
  const gridLon = Math.round(lon / precision) * precision;
  return `${gridLat.toFixed(4)},${gridLon.toFixed(4)}`;
}

/**
 * Fetches intersection context for a given coordinate.
 * @param {number} lat 
 * @param {number} lon 
 * @returns {Promise<{type: string, modifier: number}>}
 */
async function getRoadContext(lat, lon) {
  const cell = getGridCell(lat, lon);
  
  // Check cache
  const cached = contextCache.get(cell);
  if (cached && (Date.now() - cached.ts) < CACHE_TTL) {
    return cached.data;
  }

  try {
    // 50m radius search for highway=traffic_signals or highway=stop or junction=roundabout
    const query = `
      [out:json][timeout:3];
      (
        node["highway"~"traffic_signals|stop|give_way"](around:50,${lat},${lon});
        way["junction"="roundabout"](around:50,${lat},${lon});
        node["highway"="crossing"](around:50,${lat},${lon});
      );
      out tags;
    `;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: query,
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
    const data = await res.json();

    let type = 'open_road';
    let modifier = 1.5;

    const elements = data?.elements || [];
    
    if (elements.length > 0) {
      // We have some intersection features near by
      type = 'uncontrolled';
      modifier = 1.2;

      for (const el of elements) {
        if (el.tags?.junction === 'roundabout') {
          type = 'roundabout';
          modifier = 0.4;
          break; // Highest priority match
        }
        if (el.tags?.highway === 'traffic_signals') {
          type = 'traffic_light';
          modifier = 0.6;
          break;
        }
        if (el.tags?.highway === 'stop') {
          type = 'stop_sign';
          modifier = 1.0;
        }
      }
    }

    const resultData = { type, modifier };
    
    // Cache it
    contextCache.set(cell, { ts: Date.now(), data: resultData });
    
    return resultData;
  } catch (err) {
    // Fallback if API fails (rate limits, offline)
    logger.warn(`[road-context] Overpass API failed for ${cell}: ${err.message}`);
    // Assume standard uncontrolled risk if map data unavailable
    return { type: 'unknown', modifier: 1.0 };
  }
}

module.exports = {
  getRoadContext,
  getGridCell
};
