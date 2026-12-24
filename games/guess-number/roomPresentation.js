// Display adapters only; no new server events or game rules.
import { avatarById, defaultAvatarId } from '../../shared/avatars.js';

export function avatarPreset({ avatarId, member, name } = {}) {
  return avatarById.get(avatarId) ?? avatarById.get(member?.avatarId) ??
    avatarById.get(member?.pdkAvatar) ?? avatarById.get(defaultAvatarId(member?.id ?? name ?? ''));
}
export function memberStatus(member, { speaking = false, managed = false, disconnected = false } = {}) {
  if (!member) return null;
  if (member.bot) return '机器人';
  if (managed) return disconnected || !member.online ? '掉线托管' : '托管中';
  if (disconnected || !member.online) return '已离线';
  if (speaking) return '正在说话';
  if (member.voice) return '已加入语音';
  return '在线';
}
export function normalizeVolume(value, fallback = 4) {
  return Number.isFinite(value) ? Math.max(0, Math.min(4, value)) : fallback;
}
// Keep zero levels too: muting a mixed pair must not turn a disabled channel on.
export function soundMuteTransition(current, restore = { bgm: 2, sound: 4 }) {
  const levels = { bgm: normalizeVolume(current.bgm, 2), sound: normalizeVolume(current.sound) };
  return levels.bgm > 0 || levels.sound > 0
    ? { levels: { bgm: 0, sound: 0 }, restore: levels }
    : { levels: restore, restore };
}
