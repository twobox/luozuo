import { randomUUID } from 'node:crypto';
import { isWild, suggestPlays } from '../games/paodekuai/cards.js';

const difficultyNames = { easy: '休闲', standard: '标准', hard: '挑战' };
const difficultyValues = new Set(Object.keys(difficultyNames));

export function supportedDifficulty(value) {
  return difficultyValues.has(value) ? value : 'standard';
}

export function difficultyName(value) {
  return difficultyNames[supportedDifficulty(value)];
}

export function createPaodekuaiBot(difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  return {
    id: randomUUID(),
    token: null,
    name: '跑得快小落 · ' + difficultyName(level),
    bot: true,
    botGame: 'paodekuai',
    botDifficulty: level,
    botDifficultyName: difficultyName(level),
    socketId: null,
    disconnectedAt: null,
    voice: false,
  };
}

function wildCount(cards) {
  return cards.filter(isWild).length;
}

function scoreLead(item, handLength, difficulty) {
  const { cards, combo } = item;
  let score = cards.length * 12 - combo.high * 1.5 - wildCount(cards) * 5;
  if (combo.kind === 'straight' || combo.kind === 'consecutivePairs') score += 14;
  else if (combo.kind === 'pair') score += 5;
  // 避免领出直接把单张王留成最后一张
  const remain = handLength - cards.length;
  if (remain === 1 && wildCount(cards) === 0) score -= 4;
  if (difficulty === 'easy') score = -combo.high - wildCount(cards) * 6;
  return score;
}

export function choosePaodekuaiBotAction({ seat, view, difficulty }) {
  const level = supportedDifficulty(difficulty);
  const base = { id: view.id, version: view.version };

  if (view.phase === 'draw') {
    const available = (view.drawPool ?? [])
      .map((_, index) => index)
      .filter(index => !view.drawPicks?.[index]);
    const index = available[Math.floor(Math.random() * available.length)] ?? 0;
    return { ...base, type: 'draw', index };
  }

  const hand = view.hand ?? [];
  const target = view.trick?.combo ?? null;
  const options = suggestPlays(hand, target);

  if (!options.length) {
    return { ...base, type: 'pass' };
  }

  // 一手出完直接赢
  const winning = options.find(item => item.cards.length === hand.length);
  if (winning) {
    return { ...base, type: 'play', cards: winning.cards, combo: winning.combo };
  }

  // 尽量不要出完普通牌后只剩单张癞子
  const handWilds = wildCount(hand);
  const safeOptions = options.filter(item => {
    const leftCards = hand.length - item.cards.length;
    const leftWilds = handWilds - wildCount(item.cards);
    return !(leftCards > 0 && leftCards === leftWilds);
  });
  const usable = safeOptions.length ? safeOptions : options;

  const nonBombs = usable.filter(item => item.combo.kind !== 'bomb');
  const bombs = usable.filter(item => item.combo.kind === 'bomb');

  if (!target) {
    const pool = nonBombs.length ? nonBombs : bombs;
    const sorted = [...pool].sort((a, b) => scoreLead(b, hand.length, level) - scoreLead(a, hand.length, level));
    const pick = sorted[0];
    return { ...base, type: 'play', cards: pick.cards, combo: pick.combo };
  }

  const opponentMin = Math.min(
    ...Object.entries(view.counts ?? {})
      .filter(([id]) => id !== seat)
      .map(([, count]) => count),
  );

  if (nonBombs.length) {
    // 优先出顺接牌（不浪费 2 和癞子）
    const sorted = [...nonBombs].sort((a, b) =>
      (a.combo.high === 15 ? 1 : 0) - (b.combo.high === 15 ? 1 : 0)
      || wildCount(a.cards) - wildCount(b.cards)
      || a.combo.high - b.combo.high,
    );
    const pick = sorted[0];
    return { ...base, type: 'play', cards: pick.cards, combo: pick.combo };
  }

  if (bombs.length) {
    const shouldBomb = opponentMin <= 2 || hand.length <= 5 || level === 'hard';
    if (shouldBomb) {
      const sorted = [...bombs].sort((a, b) => a.combo.size - b.combo.size || a.combo.high - b.combo.high);
      const pick = sorted[0];
      return { ...base, type: 'play', cards: pick.cards, combo: pick.combo };
    }
  }

  return { ...base, type: 'pass' };
}
