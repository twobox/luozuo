import { normalizeCode, validCode } from '../shared/games.js';

const key = 'luozuo.recent-room';
let fallback = null;

export function roomCodeFromPath() {
  const code = normalizeCode(window.location.pathname.match(/^\/room\/([^/]+)\/?$/)?.[1]);
  return validCode(code) ? code : null;
}

export function recentRoom() {
  try {
    const record = JSON.parse(localStorage.getItem(key));
    return record && validCode(record.code) ? record : null;
  } catch { return fallback; }
}

export function saveRecentRoom(record) {
  fallback = record;
  try {
    if (record) localStorage.setItem(key, JSON.stringify(record));
    else localStorage.removeItem(key);
  } catch { /* History is still available in the current tab. */ }
}
