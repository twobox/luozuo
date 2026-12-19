import { randomUUID } from 'node:crypto';
import { classify, rank, suggestPlays } from '../games/doudizhu/cards.js';

const difficultyNames = { easy: '休闲', standard: '标准', hard: '挑战' };
const difficultyValues = new Set(Object.keys(difficultyNames));

export function supportedDifficulty(value) {
  return difficultyValues.has(value) ? value : 'standard';
}

export function difficultyName(value) {
  return difficultyNames[supportedDifficulty(value)];
}

export function createDoudizhuBot(difficulty = 'standard') {
  const level = supportedDifficulty(difficulty);
  return {
    id: randomUUID(),
    token: null,
    name: '斗地主小落 · ' + difficultyName(level),
    bot: true,
    botGame: 'doudizhu',
    botDifficulty: level,
    botDifficultyName: difficultyName(level),
    socketId: null,
    disconnectedAt: null,
    voice: false,
  };
}

function handBidScore(hand) {
  const counts = new Map();
  let score = 0;
  for (const card of hand) {
    if (card === 53) score += 4;
    else if (card === 52) score += 3;
    else {
      const r = rank(card);
      if (r === 15) score += 2;
      else if (r === 14) score += 0.7;
      counts.set(r, (counts.get(r) ?? 0) + 1);
    }
  }
  for (const count of counts.values()) {
    if (count === 4) score += 3.5;
  }
  return score;
}

function chooseBid(view, difficulty) {
  const score = handBidScore(view.hand ?? []);
  const offset = difficulty === 'hard' ? 0.6 : difficulty === 'easy' ? -0.8 : 0;
  const adjusted = score + offset;
  let desired = 0;
  if (adjusted >= 9.5) desired = 3;
  else if (adjusted >= 6.5) desired = 2;
  else if (adjusted >= 4.0) desired = 1;
  const currentHighest = view.highest?.points ?? 0;
  const points = desired > currentHighest ? desired : 0;
  return { type: 'bid', points };
}

function leadScore(entry, opponentLow, difficulty) {
  const { cards, combo } = entry;
  let score = cards.length * 10 - combo.high * 1.4;
  if (combo.kind === 'straight' || combo.kind === 'consecutivePairs' || combo.kind.startsWith('plane')) {
    score += 14;
  } else if (combo.kind === 'triplePair' || combo.kind === 'tripleSingle') {
    score += 9;
  } else if (combo.kind === 'pair') {
    score += 4;
  }
  if (opponentLow && difficulty !== 'easy') {
    if (combo.kind === 'single') score -= 12 - combo.high * 0.8;
    else score += 8;
  }
  return score;
}

function choosePlay(seat, view, difficulty) {
  const hand = view.hand ?? [];
  const target = view.trick?.combo;
  const options = suggestPlays(hand, target);
  if (!options.length) {
    return target ? { type: 'pass' } : { type: 'play', cards: [hand.at(-1)] };
  }

  const annotated = options.map(cards => ({ cards, combo: classify(cards, target).combo }));
  const winning = annotated.find(item => item.cards.length === hand.length);
  if (winning) return { type: 'play', cards: winning.cards };

  const isBomb = item => item.combo.kind === 'bomb' || item.combo.kind === 'rocket';
  const nonBombs = annotated.filter(item => !isBomb(item));
  const bombs = annotated.filter(isBomb);

  const isLandlord = seat === view.landlord;
  const opponentSeats = Object.keys(view.counts ?? {}).filter(id =>
    id !== seat && (isLandlord ? id !== view.landlord : id === view.landlord),
  );
  const minOpponentCards = Math.min(...opponentSeats.map(id => view.counts[id] ?? 17));
  const opponentLow = minOpponentCards <= 2;

  if (!target) {
    const pool = nonBombs.length ? nonBombs : bombs;
    if (difficulty === 'easy') {
      const sorted = [...pool].sort((a, b) => a.combo.high - b.combo.high || a.cards.length - b.cards.length);
      return { type: 'play', cards: sorted[0].cards };
    }
    const sorted = [...pool].sort((a, b) => leadScore(b, opponentLow, difficulty) - leadScore(a, opponentLow, difficulty));
    return { type: 'play', cards: sorted[0].cards };
  }

  // 农民队友配合：队友已经出大牌或快出完时选择不出
  const teammateLeading = !isLandlord && view.trick.seat !== view.landlord;
  if (teammateLeading && difficulty !== 'easy') {
    const teammateCount = view.counts?.[view.trick.seat] ?? 17;
    if (teammateCount <= 3 || target.kind === 'bomb' || target.kind === 'rocket' || target.high >= 13) {
      return { type: 'pass' };
    }
  }

  if (nonBombs.length) {
    const sorted = [...nonBombs].sort((a, b) => a.combo.high - b.combo.high || a.cards.length - b.cards.length);
    const pick = sorted[0];
    if (teammateLeading && pick.combo.high >= 14) {
      return { type: 'pass' };
    }
    return { type: 'play', cards: pick.cards };
  }

  if (bombs.length) {
    const shouldBomb = !teammateLeading && (
      minOpponentCards <= 4
      || hand.length <= 6
      || (difficulty === 'hard' && target.size >= 4)
    );
    if (shouldBomb) {
      const sortedBombs = [...bombs].sort((a, b) => (a.combo.kind === 'rocket' ? 1 : 0) - (b.combo.kind === 'rocket' ? 1 : 0) || a.combo.high - b.combo.high);
      return { type: 'play', cards: sortedBombs[0].cards };
    }
  }

  return { type: 'pass' };
}

export function chooseDoudizhuBotAction({ seat, view, difficulty }) {
  const level = supportedDifficulty(difficulty);
  if (view.offer) return { type: 'accept' };
  if (view.phase === 'bid') return chooseBid(view, level);
  return choosePlay(seat, view, level);
}
