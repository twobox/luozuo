import { randomUUID } from 'node:crypto';
import { difficultyName, supportedDifficulty } from './gomoku-local.js';
import { evaluateBestHand, preflopStrength } from '../games/texas-holdem/cards.js';

const botNames = {
  easy: '德州小落 · 休闲',
  standard: '德州小落 · 标准',
  hard: '德州小落 · 挑战',
};

export function createTexasHoldemBot(difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  return {
    id: randomUUID(),
    token: null,
    name: botNames[level],
    bot: true,
    botGame: 'texas-holdem',
    botDifficulty: level,
    botDifficultyName: difficultyName(level),
    socketId: null,
    disconnectedAt: null,
    voice: false,
  };
}

function handStrength(view, seat) {
  const hole = view.holes?.[seat];
  if (!hole) return 35;
  if (!view.community || view.community.length < 3) {
    return preflopStrength(hole);
  }
  const best = evaluateBestHand([...hole, ...view.community]);
  if (!best) return 35;
  // category 0..9 映射到 20..99
  const baseByCat = [22, 48, 66, 76, 84, 88, 93, 97, 99, 100];
  const kickerBonus = ((best.tiebreakers[0] ?? 2) - 2) * 0.6;
  return Math.min(100, Math.round(baseByCat[best.category] + kickerBonus));
}

export function chooseTexasHoldemBotAction({ seat, difficulty = 'standard', view }) {
  if (view.phase === 'done' || view.turn !== seat) return null;
  const level = supportedDifficulty(difficulty);
  const version = view.version;

  const myStack = view.stacks[seat] ?? 0;
  const myBet = view.streetBets[seat] ?? 0;
  const toCall = Math.max(0, view.currentBet - myBet);
  const maxTo = myBet + myStack;
  const minTo = Math.min(maxTo, view.currentBet === 0 ? view.bigBlind : view.currentBet + view.minRaise);
  const canRaise = myStack > toCall && maxTo >= minTo;

  const rawStrength = handStrength(view, seat);
  const noise = level === 'easy' ? (Math.random() * 24 - 12) : level === 'standard' ? (Math.random() * 14 - 7) : (Math.random() * 10 - 5);
  const strength = Math.max(0, Math.min(100, rawStrength + noise));

  const potOdds = toCall > 0 ? toCall / Math.max(1, view.pot + toCall) : 0;
  const bluff = level === 'hard' && Math.random() < 0.14;

  // 1. 无需跟注（可过牌或下注）
  if (toCall === 0) {
    if (canRaise && (strength >= (level === 'easy' ? 76 : 68) || bluff)) {
      const target = strength >= 88
        ? Math.min(maxTo, Math.max(minTo, Math.round(view.pot * 0.75)))
        : Math.min(maxTo, Math.max(minTo, Math.round(view.pot * 0.5)));
      return { type: 'raise', to: target, version };
    }
    return { type: 'check', version };
  }

  // 2. 面对下注
  // 极强牌：加注或全下
  if (strength >= 86) {
    if (canRaise && Math.random() < (level === 'hard' ? 0.78 : 0.55)) {
      const target = Math.min(maxTo, Math.max(minTo, view.currentBet + Math.max(view.minRaise, Math.round(view.pot * 0.6))));
      return { type: 'raise', to: target, version };
    }
    return { type: 'call', version };
  }

  // 中强牌：根据底池赔率决定跟注或适度加注
  if (strength >= 58 || bluff) {
    if (canRaise && (strength >= 74 || bluff) && toCall <= view.bigBlind * 4 && Math.random() < 0.35) {
      return { type: 'raise', to: minTo, version };
    }
    if (toCall <= myStack * 0.6 || potOdds < 0.36 || strength >= 68) {
      return { type: 'call', version };
    }
    return { type: 'fold', version };
  }

  // 边缘牌：便宜就跟，贵就弃
  if (strength >= 42 && toCall <= view.bigBlind * 2 && potOdds < 0.25) {
    return { type: 'call', version };
  }

  return { type: 'fold', version };
}
