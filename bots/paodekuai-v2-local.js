import { normalizeBotDifficulty } from '../shared/bots.js';
import { isWild, suggestPlays } from '../games/paodekuai-v2/cards.js';

function wildCount(cards) {
  return cards.filter(isWild).length;
}

function rankRisk(card) {
  if (card >= 52) return 7;
  const rank = Math.floor(card / 4) + 3;
  if (rank === 15) return 6;
  if (rank >= 13) return 4;
  return 1;
}

function groupShape(cards) {
  const counts = new Map();
  for (const card of cards) {
    if (isWild(card)) continue;
    const rank = Math.floor(card / 4) + 3;
    counts.set(rank, (counts.get(rank) ?? 0) + 1);
  }
  return [...counts.values()].sort((a, b) => b - a);
}

function leftoverCost(cards) {
  const groups = groupShape(cards);
  const singleGroups = groups.filter(size => size === 1).length;
  const pairs = groups.filter(size => size === 2).length;
  const wilds = wildCount(cards);
  return singleGroups * 8 + pairs * 2 + wilds * 5;
}

function leadScore(item, hand, difficulty, opponentMin) {
  const { cards, combo } = item;
  const left = hand.filter(card => !cards.includes(card));
  let score = cards.length * 22 - combo.high * 1.4;
  score -= cards.reduce((sum, card) => sum + rankRisk(card), 0) * 0.8;
  score -= wildCount(cards) * 12;
  score -= leftoverCost(left) * 0.65;
  if (combo.kind === 'straight') score += 14;
  if (combo.kind === 'consecutivePairs') score += 18;
  if (combo.kind === 'pair') score += 7;
  if (combo.kind === 'bomb') score -= difficulty === 'hard' ? 8 : 22;
  if (opponentMin <= 2) score += cards.length * 6;
  if (difficulty === 'easy') score = cards.length * 12 - combo.high * 2 - wildCount(cards) * 8;
  return score;
}

function followScore(item, hand, difficulty, opponentMin) {
  const { cards, combo } = item;
  let score = 100 - combo.high * 4;
  score -= wildCount(cards) * 12;
  score -= cards.reduce((sum, card) => sum + rankRisk(card), 0) * 0.45;
  score += cards.length * (opponentMin <= 2 ? 6 : 1);
  if (combo.kind === 'bomb') score -= opponentMin <= 2 || hand.length <= 5 ? 24 : 80;
  if (combo.kind === 'straight' || combo.kind === 'consecutivePairs') score += 4;
  if (difficulty === 'easy') score = 80 - combo.high * 2 + Math.random() * 16;
  if (difficulty === 'hard' && opponentMin <= 2) score += cards.length * 10;
  return score;
}

function selectBest(options, score) {
  return [...options].sort((a, b) => score(b) - score(a) || a.combo.high - b.combo.high)[0];
}

export function choosePaodekuaiV2BotAction({ seat, view, difficulty }) {
  const level = normalizeBotDifficulty(difficulty);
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
  if (!options.length) return { ...base, type: 'pass' };

  const opponentCounts = Object.entries(view.counts ?? {})
    .filter(([id]) => id !== seat)
    .map(([, count]) => count);
  const opponentMin = opponentCounts.length ? Math.min(...opponentCounts) : 99;
  const winning = options.filter(item => item.cards.length === hand.length);
  if (winning.length) {
    const pick = selectBest(winning, item => -wildCount(item.cards));
    return { ...base, type: 'play', cards: pick.cards, combo: pick.combo };
  }

  if (!target) {
    const pick = selectBest(options, item => leadScore(item, hand, level, opponentMin));
    return { ...base, type: 'play', cards: pick.cards, combo: pick.combo };
  }

  const normal = options.filter(item => item.combo.kind !== 'bomb');
  const bombs = options.filter(item => item.combo.kind === 'bomb');
  const shouldBomb = level === 'hard'
    ? opponentMin <= 2 || hand.length <= 5
    : level === 'standard'
      ? opponentMin <= 1 || hand.length <= 3
      : false;
  const pool = normal.length && !shouldBomb ? normal : (shouldBomb && bombs.length ? bombs : normal.length ? normal : bombs);
  const pick = selectBest(pool, item => followScore(item, hand, level, opponentMin));
  return { ...base, type: 'play', cards: pick.cards, combo: pick.combo };
}
