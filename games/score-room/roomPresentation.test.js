import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarPreset, memberStatus, normalizeVolume, soundMuteTransition } from './roomPresentation.js';

test('avatars use validated presets and a deterministic fallback', () => {
  assert.equal(avatarPreset({ member: { id: 'a', avatarId: 'cat' } }).id, 'cat');
  assert.equal(avatarPreset({ member: { id: 'a', pdkAvatar: 'fox' } }).id, 'fox');
  assert.equal(avatarPreset({ avatarId: 'https://untrusted.example/avatar.png', member: { id: 'a' } }).id,
    avatarPreset({ member: { id: 'a' } }).id);
});
test('member status prioritizes bot, hosting and offline over speaking', () => {
  assert.equal(memberStatus({ bot: true, online: true }, { speaking: true }), '机器人');
  assert.equal(memberStatus({ online: false }, { managed: true, speaking: true }), '掉线托管');
  assert.equal(memberStatus({ online: true }, { managed: true }), '托管中');
  assert.equal(memberStatus({ online: false }, { speaking: true }), '已离线');
  assert.equal(memberStatus({ online: true, voice: true }, { speaking: true }), '正在说话');
  assert.equal(memberStatus({ online: true, voice: true }), '已加入语音');
  assert.equal(memberStatus({ online: true }), '在线');
  assert.equal(memberStatus(null), null);
});
test('volume clamps to the existing 0–4 transport and mute restores the actual pair', () => {
  assert.equal(normalizeVolume(2.4), 2.4);
  assert.equal(normalizeVolume(-1), 0);
  assert.equal(normalizeVolume(9), 4);
  assert.equal(normalizeVolume(NaN, 2), 2);
  const muted = soundMuteTransition({ bgm: 0, sound: 2.4 });
  assert.deepEqual(muted.levels, { bgm: 0, sound: 0 });
  assert.deepEqual(soundMuteTransition(muted.levels, muted.restore).levels, { bgm: 0, sound: 2.4 });
});
