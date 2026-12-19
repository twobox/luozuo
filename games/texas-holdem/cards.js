export const SUITS = ['♠', '♥', '♣', '♦'];
export const RANK_FACES = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

export const HAND_CATEGORY_NAMES = [
  '高牌',
  '一对',
  '两对',
  '三条',
  '顺子',
  '同花',
  '葫芦',
  '四条',
  '同花顺',
  '皇家同花顺',
];

export function createDeck() {
  return Array.from({ length: 52 }, (_, i) => i);
}

export function cardSuit(card) {
  return Math.floor(card / 13);
}

export function cardRank(card) {
  return (card % 13) + 2; // 2..14 (A=14)
}

export function cardFace(card) {
  const suitIdx = cardSuit(card);
  const rank = cardRank(card);
  const suit = SUITS[suitIdx];
  const face = RANK_FACES[rank];
  const red = suitIdx === 1 || suitIdx === 3;
  return { suit, face, rank, red, label: `${suit}${face}` };
}

// 评估恰好 5 张牌的牌型与比较向量
export function evaluateFive(cards) {
  const ranks = cards.map(cardRank).sort((a, b) => b - a);
  const suits = cards.map(cardSuit);
  const isFlush = suits.every(s => s === suits[0]);

  // 统计各点数频次
  const freq = new Map();
  for (const r of ranks) freq.set(r, (freq.get(r) ?? 0) + 1);
  const groups = [...freq.entries()].sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]));

  // 判断顺子（含 A-5-4-3-2 最小顺子）
  let straightHigh = 0;
  if (groups.length === 5) {
    if (ranks[0] - ranks[4] === 4) {
      straightHigh = ranks[0];
    } else if (ranks[0] === 14 && ranks[1] === 5 && ranks[2] === 4 && ranks[3] === 3 && ranks[4] === 2) {
      straightHigh = 5;
    }
  }

  let category = 0;
  let tiebreakers = ranks;

  if (isFlush && straightHigh) {
    category = straightHigh === 14 ? 9 : 8;
    tiebreakers = [straightHigh];
  } else if (groups[0][1] === 4) {
    category = 7;
    tiebreakers = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    category = 6;
    tiebreakers = [groups[0][0], groups[1][0]];
  } else if (isFlush) {
    category = 5;
    tiebreakers = ranks;
  } else if (straightHigh) {
    category = 4;
    tiebreakers = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = 3;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = 2;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
  } else if (groups[0][1] === 2) {
    category = 1;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];
  }

  return {
    category,
    name: HAND_CATEGORY_NAMES[category],
    tiebreakers,
    cards: [...cards],
  };
}

export function compareEvaluated(a, b) {
  if (a.category !== b.category) return a.category - b.category;
  const len = Math.max(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (a.tiebreakers[i] ?? 0) - (b.tiebreakers[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// 从 5..7 张牌中找出最强 5 张组合
export function evaluateBestHand(cards) {
  if (!cards || cards.length < 5) return null;
  if (cards.length === 5) return evaluateFive(cards);

  let best = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const candidate = evaluateFive([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareEvaluated(candidate, best) > 0) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best;
}

// 翻前起手牌强度启发式评分 (0..100)，用于机器人决策
export function preflopStrength(hole) {
  if (!hole || hole.length < 2) return 20;
  const r1 = cardRank(hole[0]);
  const r2 = cardRank(hole[1]);
  const hi = Math.max(r1, r2);
  const lo = Math.min(r1, r2);
  const suited = cardSuit(hole[0]) === cardSuit(hole[1]);
  const gap = hi - lo;

  if (hi === lo) {
    // 口袋对：AA=98, KK=94, QQ=90, JJ=85, TT=80 ... 22=52
    return Math.min(98, 46 + hi * 3.7);
  }
  let score = hi * 3.2 + lo * 1.9;
  if (suited) score += 7;
  if (gap === 1) score += 5;
  else if (gap === 2) score += 2;
  else if (gap >= 4) score -= 5;
  if (hi === 14 && lo >= 10) score += 10;
  return Math.max(10, Math.min(92, Math.round(score)));
}
