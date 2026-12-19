const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const suits = ['♠', '♥', '♣', '♦'];
const suitNames = ['黑桃', '红桃', '梅花', '方块'];

export const handTypeNames = {
  leopard: '豹子',
  'straight-flush': '顺金',
  flush: '金花',
  straight: '顺子',
  pair: '对子',
  high: '散牌',
};

export const rankOf = card => Math.floor(card / 4);
export const suitOf = card => card % 4;
const suitStrength = card => 3 - suitOf(card);

export function cardFace(card) {
  const rank = ranks[rankOf(card)];
  const suit = suitOf(card);
  return {
    face: rank,
    suit: suits[suit],
    label: suitNames[suit] + rank,
    red: suit === 1 || suit === 3,
  };
}

export function sortHand(cards) {
  return [...cards].sort((a, b) => rankOf(b) - rankOf(a) || suitStrength(b) - suitStrength(a));
}

export function evaluateHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 3) {
    throw new Error('炸金花手牌必须为三张');
  }
  const sorted = sortHand(cards);
  const r = sorted.map(rankOf);
  const s = sorted.map(suitOf);
  const sameSuit = s[0] === s[1] && s[1] === s[2];
  const isLeopard = r[0] === r[1] && r[1] === r[2];
  const isA32 = r[0] === 12 && r[1] === 1 && r[2] === 0;
  const isNormalStraight = r[0] - r[1] === 1 && r[1] - r[2] === 1;
  const isStraight = isNormalStraight || isA32;
  const straightKey = isA32 ? [1, 0, -1] : r;

  if (isLeopard) {
    return { type: 'leopard', name: handTypeNames.leopard, category: 5, key: [r[0]], special235: false, sorted };
  }
  if (sameSuit && isStraight) {
    return { type: 'straight-flush', name: handTypeNames['straight-flush'], category: 4, key: straightKey, special235: false, sorted };
  }
  if (sameSuit) {
    return { type: 'flush', name: handTypeNames.flush, category: 3, key: r, special235: false, sorted };
  }
  if (isStraight) {
    return { type: 'straight', name: handTypeNames.straight, category: 2, key: straightKey, special235: false, sorted };
  }
  if (r[0] === r[1] || r[1] === r[2]) {
    const pairRank = r[1];
    const kicker = r[0] === r[1] ? r[2] : r[0];
    return { type: 'pair', name: handTypeNames.pair, category: 1, key: [pairRank, kicker], special235: false, sorted };
  }
  const special235 = !sameSuit && r[0] === 3 && r[1] === 1 && r[2] === 0;
  return { type: 'high', name: handTypeNames.high, category: 0, key: r, special235, sorted };
}

export function compareHands(cardsA, cardsB, { breakTieBySuit = false } = {}) {
  const a = evaluateHand(cardsA);
  const b = evaluateHand(cardsB);
  if (a.special235 && b.category === 5) return 1;
  if (b.special235 && a.category === 5) return -1;
  if (a.category !== b.category) return a.category - b.category;
  const len = Math.max(a.key.length, b.key.length);
  for (let i = 0; i < len; i++) {
    const diff = (a.key[i] ?? 0) - (b.key[i] ?? 0);
    if (diff !== 0) return diff;
  }
  if (breakTieBySuit) {
    for (let i = 0; i < 3; i++) {
      const diff = suitStrength(a.sorted[i]) - suitStrength(b.sorted[i]);
      if (diff !== 0) return diff;
    }
  }
  return 0;
}

export const betMultipliers = [1, 2, 3, 5];

export function callCost(state, seat) {
  return state.seen[seat] ? state.unit * 2 : state.unit;
}

export function raiseCost(state, seat, newUnit) {
  return state.seen[seat] ? newUnit * 2 : newUnit;
}

export function compareCost(state, seat) {
  return callCost(state, seat) * 2;
}

export function handStrength(cards) {
  const hand = evaluateHand(cards);
  if (hand.category === 5) return 0.96 + (hand.key[0] / 12) * 0.04;
  if (hand.category === 4) return 0.90 + ((hand.key[0] + 1) / 13) * 0.05;
  if (hand.category === 3) return 0.76 + (hand.key[0] / 12) * 0.12;
  if (hand.category === 2) return 0.64 + ((hand.key[0] + 1) / 13) * 0.10;
  if (hand.category === 1) return 0.36 + (hand.key[0] / 12) * 0.24;
  return 0.05 + (hand.key[0] / 12) * 0.22 + (hand.key[1] / 12) * 0.05;
}
