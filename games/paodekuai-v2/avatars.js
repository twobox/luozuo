// Presets are small, shared between this game's browser and server validation.
// No upload, external URL or HTML is accepted as an avatar.
export const avatarPresets = Object.freeze([
  { id: 'fox', label: '狐狸', glyph: '🦊', color: 'peach' },
  { id: 'panda', label: '熊猫', glyph: '🐼', color: 'mint' },
  { id: 'cat', label: '小猫', glyph: '🐱', color: 'gold' },
  { id: 'dog', label: '小狗', glyph: '🐶', color: 'peach' },
  { id: 'rabbit', label: '兔子', glyph: '🐰', color: 'rose' },
  { id: 'owl', label: '猫头鹰', glyph: '🦉', color: 'blue' },
  { id: 'frog', label: '青蛙', glyph: '🐸', color: 'mint' },
  { id: 'tiger', label: '老虎', glyph: '🐯', color: 'gold' },
  { id: 'penguin', label: '企鹅', glyph: '🐧', color: 'blue' },
  { id: 'koala', label: '考拉', glyph: '🐨', color: 'rose' },
  { id: 'bear', label: '小熊', glyph: '🐻', color: 'peach' },
  { id: 'lion', label: '狮子', glyph: '🦁', color: 'gold' },
]);
export const avatarById = new Map(avatarPresets.map(item => [item.id, item]));
export const validAvatarId = id => typeof id === 'string' && avatarById.has(id);
export function defaultAvatarId(key = '') {
  let hash = 0;
  for (const character of String(key)) hash = (hash * 31 + character.codePointAt(0)) >>> 0;
  return avatarPresets[hash % avatarPresets.length].id;
}
