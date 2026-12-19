import { randomUUID } from 'node:crypto';
import { handStrength } from '../games/zhajinhua/cards.js';

const difficultyNames = { easy: '休闲', standard: '标准', hard: '挑战' };
const difficultyValues = new Set(Object.keys(difficultyNames));

export function supportedDifficulty(value) {
  return difficultyValues.has(value) ? value : 'standard';
}

export function difficultyName(value) {
  return difficultyNames[supportedDifficulty(value)];
}

export function createZhajinhuaBot(difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  return {
    id: randomUUID(),
    token: null,
    name: '金花小落 · ' + difficultyName(level),
    bot: true,
    botGame: 'zhajinhua',
    botDifficulty: level,
    botDifficultyName: difficultyName(level),
    socketId: null,
    disconnectedAt: null,
    voice: false,
  };
}

export function chooseZhajinhuaBotAction({ seat, view, difficulty }) {
  const level = supportedDifficulty(difficulty);
  const base = { id: view.id, version: view.version };
  const opponents = view.players.filter(player => player !== seat && view.status[player] === 'active');
  const target = opponents[Math.floor(Math.random() * opponents.length)];
  const raiseOptions = view.raiseLevels ?? [];
  const hasSeen = Boolean(view.seen[seat]);

  if (!hasSeen) {
    const blindCallChance = level === 'easy' ? 0.25 : level === 'hard' ? 0.65 : 0.45;
    if (view.round <= 2 && Math.random() < blindCallChance) {
      if (level === 'hard' && raiseOptions.length && Math.random() < 0.2) {
        return { ...base, type: 'raise', unit: raiseOptions[0] };
      }
      return { ...base, type: 'call' };
    }
    return { ...base, type: 'look' };
  }

  const cards = view.hands?.[seat];
  const strength = cards ? handStrength(cards) : 0.3;
  const roll = Math.random();
  const foldThreshold = level === 'easy' ? 0.30 : level === 'hard' ? 0.20 : 0.25;
  const bluffChance = level === 'easy' ? 0.04 : level === 'hard' ? 0.22 : 0.10;

  if (strength < foldThreshold && roll > bluffChance) {
    if (view.canCompare && target && view.round >= 3 && roll < 0.35) {
      return { ...base, type: 'compare', target };
    }
    return { ...base, type: 'fold' };
  }

  if (strength >= 0.72 && raiseOptions.length && roll < (level === 'easy' ? 0.35 : 0.65)) {
    const pick = strength >= 0.90 && raiseOptions.length > 1 ? raiseOptions[Math.min(1, raiseOptions.length - 1)] : raiseOptions[0];
    return { ...base, type: 'raise', unit: pick };
  }

  if (view.canCompare && target) {
    const compareChance = view.round >= 4 ? 0.55 : strength >= 0.55 ? 0.30 : 0.18;
    if (roll < compareChance) {
      return { ...base, type: 'compare', target };
    }
  }

  if (level === 'hard' && raiseOptions.length && roll < bluffChance) {
    return { ...base, type: 'raise', unit: raiseOptions[0] };
  }

  return { ...base, type: 'call' };
}
