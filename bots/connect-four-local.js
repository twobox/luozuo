import { normalizeBotDifficulty } from '../shared/bots.js';
import { columns, rows, dropDisc, legalColumns, otherSide } from '../games/connect-four/rules.js';

const windows = [];
for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const nx = x + dx * 3, ny = y + dy * 3;
    if (nx < 0 || nx >= columns || ny < 0 || ny >= rows) continue;
    windows.push([0, 1, 2, 3].map(step => (y + dy * step) * columns + x + dx * step));
  }
}
const centerFirst = (a, b) => Math.abs(a - 3) - Math.abs(b - 3) || a - b;
function evaluate(board, side) {
  const opponent = otherSide(side);
  let score = board.reduce((sum, value, i) => sum + (value === side ? 1 : value === opponent ? -1 : 0)
    * (3 - Math.abs(i % columns - 3)), 0);
  for (const cells of windows) {
    let ours = 0, theirs = 0;
    for (const i of cells) { if (board[i] === side) ours++; else if (board[i] === opponent) theirs++; }
    if (ours && !theirs) score += [0, 1, 8, 35, 5000][ours];
    if (theirs && !ours) score -= [0, 1, 9, 42, 5000][theirs];
  }
  return score;
}

function minimax(board, turn, side, depth, alpha, beta) {
  const moves = legalColumns(board).sort(centerFirst);
  if (!moves.length) return 0;
  if (!depth) return evaluate(board, side);
  const max = turn === side;
  let score = max ? -Infinity : Infinity;
  for (const column of moves) {
    const next = dropDisc(board, turn, column);
    const value = next.line.length ? (max ? 10000 + depth : -10000 - depth)
      : minimax(next.board, otherSide(turn), side, depth - 1, alpha, beta);
    if (max) { score = Math.max(score, value); alpha = Math.max(alpha, score); }
    else { score = Math.min(score, value); beta = Math.min(beta, score); }
    if (beta <= alpha) break;
  }
  return score;
}
const pick = (items, random) => items[Math.min(items.length - 1, Math.max(0, Math.floor(random() * items.length)))];

export function chooseConnectFourBotAction({ seat, difficulty, view, random = Math.random }) {
  if (!view?.board || view.turn !== seat) return null;
  const moves = legalColumns(view.board).sort(centerFirst);
  if (!moves.length) return null;
  const level = normalizeBotDifficulty(difficulty);
  const wins = moves.filter(column => dropDisc(view.board, seat, column).line.length);
  let column;
  if (wins.length) column = wins[0];
  else {
    const depth = level === 'hard' ? 4 : level === 'standard' ? 2 : 0;
    const ranked = moves.map(column => {
      const next = dropDisc(view.board, seat, column);
      return { column, score: minimax(next.board, otherSide(seat), seat, depth, -Infinity, Infinity) };
    }).sort((a, b) => b.score - a.score || centerFirst(a.column, b.column));
    column = level === 'easy' ? pick(ranked.slice(0, 3), random).column
      : level === 'standard' ? pick(ranked.filter(item => item.score >= ranked[0].score - 2).slice(0, 2), random).column
      : ranked[0].column;
  }
  return { type: 'drop', column, id: view.id, version: view.version };
}
