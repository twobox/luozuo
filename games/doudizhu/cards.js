export const deck = Array.from({ length: 54 }, (_, id) => id);
const suits = ['♠', '♥', '♣', '♦'];
const suitNames = ['黑桃', '红桃', '梅花', '方块'];
const faces = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' };

export function rank(card) {
  return Math.floor(card / 4) + 3 + Number(card === 53);
}

export const sortCards = cards => [...cards].sort((a, b) => rank(b) - rank(a) || a - b);

export function cardFace(card) {
  if (card >= 52) {
    const label = card === 53 ? '大王' : '小王';
    return { face: label[0], suit: '王', label, red: card === 53 };
  }
  const value = rank(card);
  const face = faces[value] ?? String(value);
  return { face, suit: suits[card % 4], label: suitNames[card % 4] + face, red: card % 2 === 1 };
}

export const combinationNames = {
  single: '单张', pair: '对子', triple: '三张', tripleSingle: '三带一', triplePair: '三带二',
  straight: '顺子', consecutivePairs: '连对', plane: '飞机', planeSingles: '飞机带单牌', planePairs: '飞机带对子',
  fourSingles: '四带两单', fourPairs: '四带两对', bomb: '炸弹', rocket: '王炸',
};

function groupCards(cards) {
  const groups = new Map();
  for (const card of [...cards].sort((a, b) => a - b)) {
    const value = rank(card);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(card);
  }
  return groups;
}

function sequences(groups, width, length, exact = false) {
  const runs = [];
  for (let start = 3; start + length <= 15; start++) {
    const values = Array.from({ length }, (_, index) => start + index);
    if (values.every(value => {
      const count = groups.get(value)?.length ?? 0;
      return exact ? count === width : count >= width;
    })) runs.push(values);
  }
  return runs;
}

function combinations(cards) {
  const size = cards.length;
  const groups = groupCards(cards);
  const values = [...groups.keys()];
  const counts = [...groups.values()].map(group => group.length);
  const shape = (kind, high = values.at(-1)) => ({ kind, size, high });

  if (values.length === 1) return [shape(['', 'single', 'pair', 'triple', 'bomb'][size])];
  if (size === 2 && values[0] === 16 && values[1] === 17) return [shape('rocket')];

  const triple = values[counts.indexOf(3)];
  if (values.length === 2 && triple !== undefined) {
    if (size === 4) return [shape('tripleSingle', triple)];
    if (size === 5) return [shape('triplePair', triple)];
  }
  const four = values[counts.indexOf(4)];
  if (four !== undefined) {
    if (size === 6) return [shape('fourSingles', four)];
    if (size === 8 && counts.filter(count => count === 2).length === 2) return [shape('fourPairs', four)];
  }

  const result = [];
  for (const [kind, width, minimum, unit] of [
    ['straight', 1, 5, 1], ['consecutivePairs', 2, 3, 2],
    ['plane', 3, 2, 3], ['planeSingles', 3, 2, 4], ['planePairs', 3, 2, 5],
  ]) {
    const length = size / unit;
    if (!Number.isInteger(length) || length < minimum) continue;
    for (const run of sequences(groups, width, length, true)) {
      if (kind === 'planePairs' && groups.size - length !== length) continue;
      if (kind === 'planePairs' && values.some(value => !run.includes(value) && groups.get(value).length !== 2)) continue;
      result.push(shape(kind, run.at(-1)));
    }
  }
  return result;
}

function beats(combo, target) {
  if (!target) return true;
  if (target.kind === 'rocket') return false;
  if (combo.kind === 'rocket') return true;
  if (combo.kind === 'bomb' && target.kind !== 'bomb') return true;
  return combo.kind === target.kind && combo.size === target.size && combo.high > target.high;
}

export function classify(cards, target) {
  const options = combinations(cards);
  const combo = options.find(option => beats(option, target));
  return { combo: combo ?? options[0], allowed: Boolean(combo) };
}

export function suggestPlays(hand, target) {
  const suggestions = [];
  const groups = groupCards(hand);
  const add = cards => {
    if (classify(cards, target).allowed) suggestions.push(cards);
  };
  const withWings = (values, width, count, pairs = false) => {
    const remaining = [...groups].filter(([value]) => !values.includes(value)).map(([, group]) => group);
    const wings = pairs
      ? remaining.filter(group => group.length >= 2).slice(0, count).flatMap(group => group.slice(0, 2))
      : remaining.flat().slice(0, count);
    if (wings.length === count * (pairs ? 2 : 1)) {
      add([...values.flatMap(value => groups.get(value).slice(0, width)), ...wings]);
    }
  };

  if (!target || target.kind === 'plane' || target.kind === 'planeSingles' || target.kind === 'planePairs' ||
      target.kind === 'straight' || target.kind === 'consecutivePairs') {
    for (const [kind, width, minimum, unit, wings, pairs] of [
      ['planePairs', 3, 2, 5, true, true], ['planeSingles', 3, 2, 4, true, false], ['plane', 3, 2, 3, false, false],
      ['consecutivePairs', 2, 3, 2, false, false], ['straight', 1, 5, 1, false, false],
    ]) {
      if (target && target.kind !== kind) continue;
      const largest = target ? target.size / unit : Math.floor(hand.length / unit);
      const smallest = target ? largest : minimum;
      for (let length = largest; length >= smallest; length--) {
        for (const run of sequences(groups, width, length)) withWings(run, width, wings ? length : 0, pairs);
      }
    }
  }

  for (const [value, cards] of groups) {
    if (cards.length >= 3) {
      if (!target || target.kind === 'triplePair') withWings([value], 3, 1, true);
      if (!target || target.kind === 'tripleSingle') withWings([value], 3, 1);
    }
    if (cards.length === 4) {
      if (!target || target.kind === 'fourPairs') withWings([value], 4, 2, true);
      if (!target || target.kind === 'fourSingles') withWings([value], 4, 2);
    }
  }
  for (const width of [3, 2, 1, 4]) {
    for (const cards of groups.values()) {
      if (cards.length >= width) add(cards.slice(0, width));
    }
  }
  if (groups.has(16) && groups.has(17)) add([52, 53]);
  return suggestions;
}
