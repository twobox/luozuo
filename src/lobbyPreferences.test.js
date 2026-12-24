import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { activePlayedGame, favoriteGames, keys, normalizeNickname, readLobbyTheme, readVoiceLevel, readShortcutVoiceLevel, saveShortcutVoiceLevel, roomPreferences, recentGames, recordRecentGame, saveLobbyTheme, saveNickname, saveProfile, savedAvatar, savedNickname, saveVoiceLevel, toggleFavorite } from './lobbyPreferences.js';

beforeEach(() => {
  const items = new Map();
  globalThis.localStorage = {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key),
  };
});

test('favorites are persisted, removable and limited to open games', () => {
  assert.deepEqual(toggleFavorite('gomoku'), ['gomoku']);
  assert.deepEqual(toggleFavorite('paodekuai-v2'), ['gomoku', 'paodekuai-v2']);
  assert.deepEqual(favoriteGames(), ['gomoku', 'paodekuai-v2']);
  assert.deepEqual(toggleFavorite('guandan'), ['gomoku', 'paodekuai-v2']);
  assert.deepEqual(toggleFavorite('gomoku'), ['paodekuai-v2']);
  localStorage.setItem(keys.favorites, '["gomoku", "gomoku", "invalid", "guandan"]');
  assert.deepEqual(favoriteGames(), ['gomoku']);
});
test('recent games deduplicate, move to the front and retain five actual games', () => {
  for (const game of ['gomoku', 'go', 'paodekuai-v2', 'xiangqi', 'doudizhu', 'niuniu', 'go']) recordRecentGame(game);
  assert.deepEqual(recentGames(), ['go', 'niuniu', 'doudizhu', 'xiangqi', 'paodekuai-v2']);
  assert.deepEqual(recordRecentGame('voice-room'), recentGames());
  localStorage.setItem(keys.recent, '{invalid');
  assert.deepEqual(recentGames(), []);
});
test('only an active match with self among participants counts as played', () => {
  const room = { code: 'ABCDEF', game: 'gomoku', selfId: 'self', match: { players: ['self', 'other'], result: null } };
  assert.equal(activePlayedGame(room), 'ABCDEF:gomoku');
  assert.equal(activePlayedGame({ ...room, selfId: 'spectator' }), null);
  assert.equal(activePlayedGame({ ...room, match: null }), null);
  assert.equal(activePlayedGame({ ...room, game: 'voice-room' }), null);
  assert.equal(activePlayedGame({ ...room, match: { ...room.match, result: {} } }), null);
});
test('existing nickname/avatar keys are preserved, profile validation matches server constraints', () => {
  localStorage.setItem('luozuo.name', '原昵称');
  localStorage.setItem('luozuo:paodekuai-v2:avatar', 'panda');
  assert.equal(savedNickname(), '原昵称'); assert.equal(savedAvatar(), 'panda');
  assert.equal(saveProfile('  新昵称 ', 'fox'), true);
  assert.equal(savedNickname(), '新昵称'); assert.equal(savedAvatar(), 'fox');
  assert.equal(saveProfile('恶意\u202E昵称', 'panda'), false);
  assert.equal(saveProfile('合法昵称', 'invalid'), false);
  assert.equal(normalizeNickname('a'.repeat(17)), null);
  saveNickname('下次入房'); assert.equal(savedNickname(), '下次入房');
  assert.equal(saveProfile('', null), true); assert.equal(savedNickname(), ''); assert.equal(savedAvatar(), null);
});
test('theme and voice preferences survive reload and sanitize invalid values', () => {
  assert.equal(readLobbyTheme(), 'system'); assert.equal(readVoiceLevel(), 4);
  saveLobbyTheme('dark'); saveVoiceLevel(2);
  assert.equal(readLobbyTheme(), 'dark'); assert.equal(readVoiceLevel(), 2);
  saveLobbyTheme('invalid'); saveVoiceLevel(999);
  assert.equal(readLobbyTheme(), 'dark'); assert.equal(readVoiceLevel(), 4);
  localStorage.setItem(keys.voice, 'NaN'); assert.equal(readVoiceLevel(), 4);
});

test('room preferences are optional local snapshots and preserve independent zero-volume choices', () => {
  saveProfile('棋友', 'owl');
  saveVoiceLevel(2);
  assert.equal(readShortcutVoiceLevel(), 2);
  saveShortcutVoiceLevel(0);
  saveLobbyTheme('dark');
  const snapshot = roomPreferences();
  assert.equal(snapshot.nickname, '棋友');
  assert.equal(snapshot.avatarId, 'owl');
  assert.equal(snapshot.voiceLevel, 2);
  assert.equal(snapshot.shortcutVoiceLevel, 0);
  assert.equal(snapshot.theme, 'dark');
  assert.ok(Object.isFrozen(snapshot));
  saveShortcutVoiceLevel(999);
  assert.equal(roomPreferences().shortcutVoiceLevel, 4);
  assert.equal(snapshot.shortcutVoiceLevel, 0);
});
