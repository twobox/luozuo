// The shared server intentionally accepts only the platform's six reactions.
// V2's additional emoji use the existing text-message transport; no shared
// rules or server changes are needed. Other V2 clients recognize the emoji.
import { reactions } from '../../shared/games.js';

const items = [
  ['👏', '鼓掌'], ['👍', '点赞'], ['😂', '笑哭'], ['🔥', '火热'], ['❤️', '爱心'], ['🎉', '庆祝'],
  ['😀', '开心'], ['😄', '大笑'], ['😆', '笑翻'], ['😅', '尴尬笑'], ['😉', '眨眼'], ['😎', '得意'],
  ['😍', '喜欢'], ['🤔', '思考'], ['😮', '惊讶'], ['😳', '害羞'], ['😭', '大哭'], ['😤', '不服'],
  ['😡', '生气'], ['😴', '困了'], ['🙏', '拜托'], ['🤝', '握手'], ['💪', '加油'], ['💯', '满分'],
];
export const v2Reactions = Object.freeze(items.map(([emoji, label]) => Object.freeze({ emoji, label })));
const palette = new Set(items.map(([emoji]) => emoji));

export function reactionPayload(emoji) {
  if (!palette.has(emoji)) throw new Error('请选择跑得快 V2 表情');
  return reactions.includes(emoji) ? { reaction: emoji } : { text: emoji };
}
export function isChatReaction(message) {
  return message.kind === 'reaction' || (message.kind === 'chat' && palette.has(message.text));
}
