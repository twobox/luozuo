export const deck = Array.from({ length: 54 }, (_, id) => id);

const suits = ['♠', '♥', '♣', '♦'];
const suitNames = ['黑桃', '红桃', '梅花', '方块'];
const rankNames = {
  3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王',
};

export const combinationNames = {
  single: '单张',
  pair: '对子',
  straight: '顺子',
  consecutivePairs: '连对',
  bomb: '炸弹',
};

export function isWild(card) {
  return card >= 52;
}

export function rank(card) {
  if (card === 52) return 16;
  if (card === 53) return 17;
  return Math.floor(card / 4) + 3;
}

export function rankLabel(value) {
  return rankNames[value] ?? String(value);
}

export function drawStrength(card) {
  const suitOrder = card >= 52 ? 3 : 3 - (card % 4);
  return rank(card) * 4 + suitOrder;
}

export const sortCards = cards => [...cards].sort((a, b) => rank(b) - rank(a) || a - b);

export function cardFace(card) {
  if (card >= 52) {
    const label = card === 53 ? '大王' : '小王';
    return { face: label[0], suit: '王', label, red: card === 53, wild: true };
  }
  const value = rank(card);
  const face = rankNames[value];
  const suit = card % 4;
  return {
    face,
    suit: suits[suit],
    label: suitNames[suit] + face,
    red: suit === 1 || suit === 3,
    wild: false,
  };
}

function rangeLabel(low, high) {
  const parts = [];
  for (let r = low; r <= high; r++) parts.push(rankLabel(r));
  return parts.join('-');
}

function comboKey(combo) {
  return `${combo.kind}:${combo.size}:${combo.low}:${combo.high}`;
}

export function beats(combo, target) {
  if (!combo) return false;
  if (!target) return true;
  if (combo.kind === 'bomb') {
    if (target.kind !== 'bomb') return true;
    return combo.size > target.size || (combo.size === target.size && combo.high > target.high);
  }
  if (target.kind === 'bomb') return false;
  if (combo.kind !== target.kind || combo.size !== target.size) return false;
  if (combo.kind === 'single' || combo.kind === 'pair') {
    return combo.high > target.high;
  }
  if (combo.kind === 'straight' || combo.kind === 'consecutivePairs') {
    return combo.high > target.high;
  }
  return false;
}

export function interpretations(cards, target = null) {
  if (!Array.isArray(cards) || !cards.length) return [];
  const wilds = cards.filter(isWild);
  const normals = cards.filter(card => !isWild(card));
  // V2 允许王在无普通牌时作为最高单张或对子收尾，避免残局无法操作。
  const size = cards.length;
  if (!normals.length) {
    const combo = size === 1
      ? { kind: 'single', size: 1, low: 17, high: 17, label: '王' }
      : size === 2
        ? { kind: 'pair', size: 2, low: 17, high: 17, label: '对王' }
        : { kind: 'bomb', size, low: 17, high: 17, label: `${size}王炸` };
    if (!target || beats(combo, target)) return [{ ...combo, key: comboKey(combo) }];
    return [];
  }
  const counts = new Map();
  for (const card of normals) {
    const r = rank(card);
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  const uniqueRanks = [...counts.keys()].sort((a, b) => a - b);
  const results = [];
  const seen = new Set();
  const push = combo => {
    const key = comboKey(combo);
    if (seen.has(key)) return;
    seen.add(key);
    if (!target || beats(combo, target)) results.push({ ...combo, key });
  };

  if (size === 1) {
    const r = uniqueRanks[0];
    push({ kind: 'single', size: 1, low: r, high: r, label: rankLabel(r) });
  }

  if (size === 2 && uniqueRanks.length === 1) {
    const r = uniqueRanks[0];
    push({ kind: 'pair', size: 2, low: r, high: r, label: '对' + rankLabel(r) });
  }

  if (size >= 3 && uniqueRanks.length === 1) {
    const r = uniqueRanks[0];
    push({ kind: 'bomb', size, low: r, high: r, label: `${size}炸(${rankLabel(r)})` });
  }

  // 顺子：3 张及以上连续单牌（3..A，2 不进顺子）
  if (size >= 3 && uniqueRanks.length === normals.length && !counts.has(15)) {
    const minR = uniqueRanks[0];
    const maxR = uniqueRanks.at(-1);
    if (maxR - minR < size) {
      const startMin = Math.max(3, maxR - size + 1);
      const startMax = Math.min(14 - size + 1, minR);
      for (let start = startMin; start <= startMax; start++) {
        const end = start + size - 1;
        push({ kind: 'straight', size, low: start, high: end, label: `顺子 ${rangeLabel(start, end)}` });
      }
    }
  }

  // 连对：2 对及以上连续对子（3..A，2 不进连对）
  if (size >= 4 && size % 2 === 0 && !counts.has(15)) {
    const maxCount = Math.max(...counts.values());
    if (maxCount <= 2) {
      const pairCount = size / 2;
      const minR = uniqueRanks[0];
      const maxR = uniqueRanks.at(-1);
      if (maxR - minR < pairCount) {
        const startMin = Math.max(3, maxR - pairCount + 1);
        const startMax = Math.min(14 - pairCount + 1, minR);
        for (let start = startMin; start <= startMax; start++) {
          let needed = 0;
          for (let r = start; r < start + pairCount; r++) {
            needed += 2 - (counts.get(r) ?? 0);
          }
          if (needed === wilds.length) {
            const end = start + pairCount - 1;
            push({ kind: 'consecutivePairs', size, low: start, high: end, label: `连对 ${rangeLabel(start, end)}` });
          }
        }
      }
    }
  }

  return results;
}

export function matchInterpretation(cards, target, requested) {
  const options = interpretations(cards, target);
  if (!options.length) return null;
  if (!requested) return options.length === 1 ? options[0] : options[0];
  const reqKey = requested.key ?? comboKey(requested);
  return options.find(option => option.key === reqKey) ?? null;
}

export function suggestPlays(hand, target = null) {
  const wilds = hand.filter(isWild);
  const normals = hand.filter(card => !isWild(card));
  if (!normals.length) {
    return interpretations(wilds, target).map(combo => ({ cards: sortCards(wilds), combo }));
  }

  const groups = new Map();
  for (const card of [...normals].sort((a, b) => rank(a) - rank(b) || a - b)) {
    const r = rank(card);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(card);
  }
  const ranks = [...groups.keys()].sort((a, b) => a - b);

  const suggestions = [];
  const seen = new Set();
  const add = (cards, combo) => {
    const key = combo.key + '|' + sortCards(cards).join(',');
    if (seen.has(key)) return;
    seen.add(key);
    suggestions.push({ cards: sortCards(cards), combo });
  };

  const tryCards = cards => {
    for (const combo of interpretations(cards, target)) {
      add(cards, combo);
    }
  };

  // 单张
  if (!target || target.kind === 'single') {
    for (const r of ranks) tryCards([groups.get(r)[0]]);
  }

  // 对子（纯对子 + 单张配 1 癞子）
  if (!target || target.kind === 'pair') {
    for (const r of ranks) {
      const g = groups.get(r);
      if (g.length >= 2) tryCards(g.slice(0, 2));
      else if (wilds.length >= 1) tryCards([g[0], wilds[0]]);
    }
  }

  // 顺子（3 张起）
  if (!target || target.kind === 'straight') {
    const lengths = target ? [target.size] : [3, 4, 5, 6];
    for (const len of lengths) {
      if (len > hand.length) continue;
      const startMin = 3;
      const startMax = 14 - len + 1;
      for (let start = startMin; start <= startMax; start++) {
        const picked = [];
        let missing = 0;
        for (let r = start; r < start + len; r++) {
          const g = groups.get(r);
          if (g?.length) picked.push(g[0]);
          else missing++;
        }
        if (picked.length > 0 && missing <= wilds.length) {
          const cards = [...picked, ...wilds.slice(0, missing)];
          const match = interpretations(cards, target).find(c => c.kind === 'straight' && c.low === start && c.size === len);
          if (match) add(cards, match);
        }
      }
    }
  }

  // 连对（2 对起）
  if (!target || target.kind === 'consecutivePairs') {
    const pairLens = target ? [target.size / 2] : [2, 3];
    for (const pLen of pairLens) {
      if (pLen * 2 > hand.length) continue;
      const startMin = 3;
      const startMax = 14 - pLen + 1;
      for (let start = startMin; start <= startMax; start++) {
        const picked = [];
        let missing = 0;
        for (let r = start; r < start + pLen; r++) {
          const g = groups.get(r);
          if (!g) missing += 2;
          else if (g.length === 1) { picked.push(g[0]); missing += 1; }
          else picked.push(g[0], g[1]);
        }
        if (picked.length > 0 && missing <= wilds.length) {
          const cards = [...picked, ...wilds.slice(0, missing)];
          const match = interpretations(cards, target).find(c => c.kind === 'consecutivePairs' && c.low === start && c.size === pLen * 2);
          if (match) add(cards, match);
        }
      }
    }
  }

  // 炸弹（3/4/5/6 张，纯同点或配 1–2 张癞子）
  for (const r of ranks) {
    const g = groups.get(r);
    for (let w = 0; w <= wilds.length; w++) {
      const total = g.length + w;
      if (total >= 3) {
        tryCards([...g, ...wilds.slice(0, w)]);
      }
      if (g.length >= 3 && w === 0 && g.length === 4) {
        // 也可拆出 3 炸
        tryCards(g.slice(0, 3));
      }
    }
  }

  return suggestions;
}
