// Stateless reference helpers. Preserve the server's existing chat protocol.
import { reactions } from '../../shared/games.js';

export const CHAT_LIMIT = 200;
export const CHAT_VOICE_COOLDOWN_MS = 3000;
export const chatReactions = Object.freeze([
  ['👏', '鼓掌'], ['👍', '点赞'], ['😂', '笑哭'], ['🔥', '火热'], ['❤️', '爱心'], ['🎉', '庆祝'],
  ['😀', '开心'], ['😄', '大笑'], ['😆', '笑翻'], ['😅', '尴尬笑'], ['😉', '眨眼'], ['😎', '得意'],
  ['😍', '喜欢'], ['🤔', '思考'], ['😮', '惊讶'], ['😳', '害羞'], ['😭', '大哭'], ['😤', '不服'],
  ['😡', '生气'], ['😴', '困了'], ['🙏', '拜托'], ['🤝', '握手'], ['💪', '加油'], ['💯', '满分'],
].map(([emoji, label]) => Object.freeze({ emoji, label })));
const palette = new Set(chatReactions.map(item => item.emoji));

// The server accepts only six reaction IDs. Send additional emoji as text.
export function reactionPayload(emoji) {
  if (!palette.has(emoji)) throw new Error('请选择内置表情');
  return reactions.includes(emoji) ? { reaction: emoji } : { text: emoji };
}
export function isChatReaction(message) {
  return message.kind === 'reaction' || (message.kind === 'chat' && palette.has(message.text));
}
export function chatLength(value) { return [...value].length; }
export function limitChatText(value) { return [...value].slice(0, CHAT_LIMIT).join(''); }
export function chatTextPayload(value) {
  const text = value.trim();
  return text && chatLength(text) <= CHAT_LIMIT ? { text } : null;
}
export function draftAfterSend(current, submitted) { return current === submitted ? '' : current; }

// A room snapshot can include multiple new messages or a trimmed history.
export function newOtherMessages(previous, messages, selfId) {
  const known = new Set(previous.map(message => message.id));
  return messages.filter(message => !known.has(message.id) && message.kind !== 'system' && message.from !== selfId);
}
export function followsLatest({ scrollHeight, scrollTop, clientHeight }, tolerance = 24) {
  return scrollHeight - scrollTop - clientHeight <= tolerance;
}
export function cooldownSeconds(until, now = Date.now()) {
  return Math.max(0, Math.ceil((until - now) / 1000));
}
