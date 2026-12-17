import { normalizeCode, validCode } from '../shared/games.js';

const key = 'luozuo.recent-room';
const maxRecentAge = 24 * 60 * 60_000;
let fallback = null;

export function roomCodeFromPath() {
  const code = normalizeCode(window.location.pathname.match(/^\/room\/([^/]+)\/?$/)?.[1]);
  return validCode(code) ? code : null;
}

export function recentRoom() {
  try {
    const record = JSON.parse(localStorage.getItem(key));
    if (!record || !validCode(record.code)) return null;
    if (record.updatedAt && Date.now() - record.updatedAt > maxRecentAge) {
      localStorage.removeItem(key);
      return null;
    }
    return record;
  } catch { return fallback; }
}

export function saveRecentRoom(record) {
  const stored = record ? { ...record, updatedAt: record.updatedAt ?? Date.now() } : null;
  fallback = stored;
  try {
    if (stored) localStorage.setItem(key, JSON.stringify(stored));
    else localStorage.removeItem(key);
  } catch { /* History is still available in the current tab. */ }
}
