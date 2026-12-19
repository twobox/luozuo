import { normalizeBotDifficulty } from '../shared/bots.js';
import { estimateFourCards } from '../games/niuniu/cards.js';

export function chooseNiuniuBotAction({ seat, view, difficulty }) {
  const level = normalizeBotDifficulty(difficulty);
  const base = { id: view.id, version: view.version };

  if (view.phase === 'reveal') {
    return { ...base, type: 'reveal' };
  }

  const visible = (view.hands?.[seat] ?? []).filter(card => card !== null && card !== undefined);
  const strength = estimateFourCards(visible);
  const roll = Math.random();

  if (view.phase === 'rob') {
    if (level === 'easy') {
      return { ...base, type: 'rob', multiplier: strength >= 0.7 ? 1 : roll < 0.25 ? 1 : 0 };
    }
    if (strength >= 0.80) return { ...base, type: 'rob', multiplier: level === 'hard' ? 3 : 2 };
    if (strength >= 0.62) return { ...base, type: 'rob', multiplier: level === 'hard' ? 2 : 1 };
    if (strength >= 0.48 && roll < 0.45) return { ...base, type: 'rob', multiplier: 1 };
    return { ...base, type: 'rob', multiplier: 0 };
  }

  if (view.phase === 'bet') {
    if (level === 'easy') {
      return { ...base, type: 'bet', multiplier: strength >= 0.65 ? 2 : 1 };
    }
    if (strength >= 0.82) return { ...base, type: 'bet', multiplier: level === 'hard' ? 5 : 3 };
    if (strength >= 0.62) return { ...base, type: 'bet', multiplier: level === 'hard' ? 3 : 2 };
    if (strength >= 0.48 && roll < 0.5) return { ...base, type: 'bet', multiplier: 2 };
    return { ...base, type: 'bet', multiplier: 1 };
  }

  return { ...base, type: 'reveal' };
}
