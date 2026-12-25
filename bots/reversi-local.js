import { normalizeBotDifficulty } from '../shared/bots.js';
import { discCounts, legalMoves, otherSide, placeDisc } from '../games/reversi/rules.js';

const weights = [
  120,-30,18,8,8,18,-30,120,
  -30,-45,-6,-4,-4,-6,-45,-30,
  18,-6,9,5,5,9,-6,18,
  8,-4,5,2,2,5,-4,8,
  8,-4,5,2,2,5,-4,8,
  18,-6,9,5,5,9,-6,18,
  -30,-45,-6,-4,-4,-6,-45,-30,
  120,-30,18,8,8,18,-30,120,
];
const pick = (items, random) => items[Math.min(items.length - 1, Math.max(0, Math.floor(random() * items.length)))];

function evaluate(board, side) {
  const opponent = otherSide(side);
  const ours = legalMoves(board, side), theirs = legalMoves(board, opponent);
  const counts = discCounts(board);
  const diff = counts[side] - counts[opponent];
  if (!ours.length && !theirs.length) return Math.sign(diff) * 10000 + diff;
  const position = board.reduce((score, value, i) => score + (value === side ? weights[i] : value === opponent ? -weights[i] : 0), 0);
  const empty = 64 - counts.black - counts.white;
  return position + (ours.length - theirs.length) * 10 + diff * (empty < 15 ? 6 : -0.4);
}

function minimax(board, turn, perspective, depth, alpha, beta) {
  const moves = legalMoves(board, turn);
  if (!moves.length) {
    if (!legalMoves(board, otherSide(turn)).length) return evaluate(board, perspective);
    if (depth === 0) return evaluate(board, perspective);
    return minimax(board, otherSide(turn), perspective, depth - 1, alpha, beta);
  }
  if (depth === 0) return evaluate(board, perspective);
  const max = turn === perspective;
  let value = max ? -Infinity : Infinity;
  for (const i of moves.sort((a, b) => weights[b] - weights[a])) {
    const score = minimax(placeDisc(board, turn, i).board, otherSide(turn), perspective, depth - 1, alpha, beta);
    if (max) { value = Math.max(value, score); alpha = Math.max(alpha, value); }
    else { value = Math.min(value, score); beta = Math.min(beta, value); }
    if (alpha >= beta) break;
  }
  return value;
}

export function chooseReversiBotAction({ seat, difficulty, view, random = Math.random }) {
  if (!view?.board || view.turn !== seat) return null;
  const moves = legalMoves(view.board, seat);
  if (!moves.length) return null; // Rules automatically pass when no move exists.
  const level = normalizeBotDifficulty(difficulty);
  let index;
  if (level === 'easy') {
    // Capture-oriented, but varies moves instead of playing one fixed opening.
    const ranked = moves.map(i => ({ i, score: placeDisc(view.board, seat, i).flipped.length + weights[i] * 0.1 }))
      .sort((a, b) => b.score - a.score);
    index = pick(ranked.slice(0, Math.min(3, ranked.length)), random).i;
  } else {
    const depth = level === 'hard' ? 3 : 1;
    const ranked = moves.map(i => ({ i, score: minimax(placeDisc(view.board, seat, i).board,
      otherSide(seat), seat, depth, -Infinity, Infinity) })).sort((a, b) => b.score - a.score || a.i - b.i);
    index = level === 'hard' ? ranked[0].i : pick(ranked.filter(item => item.score >= ranked[0].score - 5).slice(0, 3), random).i;
  }
  return { type: 'move', index, id: view.id, version: view.version };
}
