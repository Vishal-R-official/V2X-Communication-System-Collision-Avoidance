/**
 * security.js — Browser-side auth helpers
 *
 * Token stored in sessionStorage (cleared on tab close, not persisted cross-tab)
 * User profile stored in localStorage (persisted)
 */

const TOKEN_KEY = 'v2x_token';
const USER_KEY  = 'v2x_user';

export function storeToken(token) {
  try { sessionStorage.setItem(TOKEN_KEY, token); } catch {}
}

export function getToken() {
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function clearToken() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {}
}

export function storeUser(user) {
  try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch {}
}

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

/**
 * Decode JWT payload without verification (client-side only for UI purposes)
 */
export function decodeTokenPayload(token) {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json   = decodeURIComponent(
      atob(base64)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(json);
  } catch { return null; }
}

/**
 * Check if a JWT token is still valid (not expired)
 */
export function isTokenValid(token) {
  if (!token) return false;
  const payload = decodeTokenPayload(token);
  if (!payload?.exp) return false;
  return payload.exp * 1000 > Date.now() + 60_000; // 1-min buffer
}
