const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const suits = ['♠', '♥', '♣', '♦'];
const suitNames = ['黑桃', '红桃', '梅花', '方块'];
const niuNames = ['无牛', '牛一', '牛二', '牛三', '牛四', '牛五', '牛六', '牛七', '牛八', '牛九', '牛牛'];

export const robMultipliers = [0, 1, 2, 3];
export const betMultipliers = [1, 2, 3, 5];

export const rankOf = card => Math.floor(card / 4);
export const suitOf = card => card % 4;
export const pointValue = card => Math.min(10, rankOf(card) + 1);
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

export function sortCardsDesc(cards) {
  return [...cards].sort((a, b) => rankOf(b) - rankOf(a) || suitStrength(b) - suitStrength(a));
}

function highestCardKey(cards) {
  const top = sortCardsDesc(cards)[0];
  return [rankOf(top), suitStrength(top)];
}

export function evaluateHand(cards) {
  if (!Array.isArray(cards) || cards.length !== 5) {
    throw new Error('牛牛手牌必须为五张');
  }
  const sorted = sortCardsDesc(cards);
  const points = sorted.map(pointValue);
  const totalPoints = points.reduce((sum, value) => sum + value, 0);

  // 五小牛：五张牌点数均小于 5 且总和 <= 10
  if (points.every(value => value < 5) && totalPoints <= 10) {
    return {
      type: 'five-small',
      name: '五小牛',
      category: 13,
      multiplier: 5,
      key: highestCardKey(sorted),
      group3: sorted.slice(0, 3),
      group2: sorted.slice(3),
      sorted,
    };
  }

  // 炸弹牛：四张同点
  const counts = new Map();
  for (const card of sorted) {
    const r = rankOf(card);
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  const bombEntry = [...counts.entries()].find(([, count]) => count === 4);
  if (bombEntry) {
    const bombRank = bombEntry[0];
    const quad = sorted.filter(card => rankOf(card) === bombRank);
    const kicker = sorted.filter(card => rankOf(card) !== bombRank);
    return {
      type: 'bomb',
      name: '炸弹牛',
      category: 12,
      multiplier: 4,
      key: [bombRank, ...highestCardKey(sorted)],
      group3: quad.slice(0, 3),
      group2: [quad[3], ...kicker],
      sorted,
    };
  }

  // 五花牛：五张均为 J/Q/K
  if (sorted.every(card => rankOf(card) >= 10)) {
    return {
      type: 'five-flower',
      name: '五花牛',
      category: 11,
      multiplier: 4,
      key: highestCardKey(sorted),
      group3: sorted.slice(0, 3),
      group2: sorted.slice(3),
      sorted,
    };
  }

  // 标准牛牛：寻找三张之和为 10 的倍数的最佳组合
  let best = null;
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 4; j++) {
      for (let k = j + 1; k < 5; k++) {
        if ((points[i] + points[j] + points[k]) % 10 !== 0) continue;
        const restIdx = [0, 1, 2, 3, 4].filter(idx => idx !== i && idx !== j && idx !== k);
        const rem = (points[restIdx[0]] + points[restIdx[1]]) % 10;
        const category = rem === 0 ? 10 : rem;
        if (!best || category > best.category) {
          best = {
            category,
            group3: [sorted[i], sorted[j], sorted[k]],
            group2: [sorted[restIdx[0]], sorted[restIdx[1]]],
          };
        }
      }
    }
  }

  if (best) {
    const multiplier = best.category === 10 ? 3 : best.category >= 7 ? 2 : 1;
    return {
      type: 'niu-' + best.category,
      name: niuNames[best.category],
      category: best.category,
      multiplier,
      key: highestCardKey(sorted),
      group3: best.group3,
      group2: best.group2,
      sorted,
    };
  }

  return {
    type: 'no-niu',
    name: niuNames[0],
    category: 0,
    multiplier: 1,
    key: highestCardKey(sorted),
    group3: [],
    group2: sorted,
    sorted,
  };
}

export function compareHands(cardsA, cardsB) {
  const a = evaluateHand(cardsA);
  const b = evaluateHand(cardsB);
  if (a.category !== b.category) return a.category - b.category;
  const len = Math.max(a.key.length, b.key.length);
  for (let i = 0; i < len; i++) {
    const diff = (a.key[i] ?? 0) - (b.key[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function estimateFourCards(cards) {
  if (!Array.isArray(cards) || cards.length < 4) return 0.3;
  const pts = cards.slice(0, 4).map(pointValue);
  let score = 0.25;
  // 已经有三张凑成 10 的倍数
  for (let i = 0; i < 2; i++) {
    for (let j = i + 1; j < 3; j++) {
      for (let k = j + 1; k < 4; k++) {
        if ((pts[i] + pts[j] + pts[k]) % 10 === 0) {
          const rest = pts.find((_, idx) => idx !== i && idx !== j && idx !== k);
          score = Math.max(score, rest === 10 ? 0.85 : rest >= 7 ? 0.68 : 0.55);
        }
      }
    }
  }
  // 四张全花牌或四张小牌加分
  if (cards.slice(0, 4).every(card => rankOf(card) >= 10)) score = Math.max(score, 0.82);
  if (pts.every(value => value < 5) && pts.reduce((a, b) => a + b, 0) <= 8) score = Math.max(score, 0.88);
  const tenCount = pts.filter(value => value === 10).length;
  if (tenCount >= 2) score = Math.max(score, 0.52);
  return score;
}
