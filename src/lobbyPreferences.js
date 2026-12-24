import { gameById, isSocialRoom } from '../shared/games.js';
import { validAvatarId } from '../shared/avatars.js';
import { gameAudioLevel, gameBgmLevel } from './gameAudio.js';

export const keys = Object.freeze({
  name: 'luozuo.name',
  // Reuse the existing V2 avatar preference so both entry points stay in sync.
  avatar: 'luozuo:paodekuai-v2:avatar',
  favorites: 'luozuo.favorite-games',
  recent: 'luozuo.recent-games',
  theme: 'luozuo.lobby-theme',
  voice: 'luozuo.voice-volume',
  shortcutVoice: 'luozuo.shortcut-voice-volume',
});
export const recentLimit = 5;
const memory = new Map();

function read(key) {
  try { return localStorage.getItem(key); }
  catch { return memory.get(key) ?? null; }
}
function write(key, value) {
  memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* Preferences still work in the current tab. */ }
}
function readArray(key) {
  try { const value = JSON.parse(read(key)); return Array.isArray(value) ? value : []; }
  catch { return []; }
}
const available = id => typeof id === 'string' && gameById.get(id)?.available === true;
const playable = id => available(id) && !isSocialRoom(id);

export function normalizeNickname(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if ([...name].length > 16 || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name)) return null;
  return name;
}
export function savedNickname() { return normalizeNickname(read(keys.name)) ?? ''; }
export function savedAvatar() { const id = read(keys.avatar); return validAvatarId(id) ? id : null; }
export function saveProfile(name, avatar) {
  const valid = normalizeNickname(name);
  if (valid === null || (avatar !== null && !validAvatarId(avatar))) return false;
  write(keys.name, valid || null);
  write(keys.avatar, avatar);
  return true;
}
export function saveNickname(name) {
  const valid = normalizeNickname(name);
  if (valid !== null) write(keys.name, valid || null);
}

export function favoriteGames() { return [...new Set(readArray(keys.favorites).filter(available))]; }
export function toggleFavorite(id) {
  const favorites = favoriteGames();
  if (!available(id)) return favorites;
  const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id];
  write(keys.favorites, JSON.stringify(next));
  return next;
}
export function recentGames() { return [...new Set(readArray(keys.recent).filter(playable))].slice(0, recentLimit); }
export function recordRecentGame(id) {
  const recent = recentGames();
  if (!playable(id)) return recent;
  const next = [id, ...recent.filter(item => item !== id)].slice(0, recentLimit);
  write(keys.recent, JSON.stringify(next));
  return next;
}
// Only the participant in a real, ongoing game qualifies; browsing/spectating never does.
export function activePlayedGame(room) {
  return room?.selfId && playable(room.game) && room.match && !room.match.result &&
    room.match.players?.includes(room.selfId) ? `${room.code}:${room.game}` : null;
}
export function readLobbyTheme() {
  const value = read(keys.theme);
  return value === 'light' || value === 'dark' ? value : 'system';
}
export function saveLobbyTheme(value) {
  if (['system', 'light', 'dark'].includes(value)) write(keys.theme, value);
}
export function readVoiceLevel() {
  const raw = read(keys.voice);
  const value = Number(raw);
  return raw !== null && Number.isFinite(value) ? Math.min(4, Math.max(0, value)) : 4;
}
export function saveVoiceLevel(value) {
  if (typeof value === 'number' && Number.isFinite(value)) write(keys.voice, String(Math.min(4, Math.max(0, value))));
}

export function readShortcutVoiceLevel() {
  const raw = read(keys.shortcutVoice);
  return raw !== null && Number.isFinite(Number(raw)) ? Math.min(4, Math.max(0, Number(raw))) : readVoiceLevel();
}
export function saveShortcutVoiceLevel(value) {
  if (typeof value === 'number' && Number.isFinite(value)) write(keys.shortcutVoice, String(Math.min(4, Math.max(0, value))));
}
// Optional, read-only snapshot for any game. Never send the full object to the server.
export function roomPreferences() {
  return Object.freeze({
    nickname: savedNickname(), avatarId: savedAvatar(), theme: readLobbyTheme(),
    soundLevel: gameAudioLevel(), bgmLevel: gameBgmLevel(),
    voiceLevel: readVoiceLevel(), shortcutVoiceLevel: readShortcutVoiceLevel(),
  });
}
