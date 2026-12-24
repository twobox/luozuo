import { normalizeBotDifficulty } from '../shared/bots.js';
import { fileOf, rankOf, inCheck, legalTargets, movedBoard, opposite, sideOf } from '../games/xiangqi/board.js';

const values = { K: 10000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 };
const mate = 100000;

function evaluate(board, side) {
  let score = 0;
  for (const [index, piece] of board.entries()) {
    if (!piece) continue;
    const owner = sideOf(piece), kind = piece[1];
    const progress = owner === 'red' ? 9 - rankOf(index) : rankOf(index);
    const center = 4 - Math.abs(fileOf(index) - 4);
    let value = values[kind];
    if (kind === 'P') value += progress * 7 + (progress >= 5 ? 28 + center * 3 : 0);
    if (kind === 'N' || kind === 'C' || kind === 'R') value += center * 5 + Math.min(progress, 7) * 4;
    score += owner === side ? value : -value;
  }
  return score;
}

function moves(board, side, search = false) {
  const result = [];
  for (const [from, piece] of board.entries()) {
    if (sideOf(piece) !== side) continue;
    for (const to of legalTargets(board, side, from)) {
      const boardAfter = movedBoard(board, from, to);
      const value = search ? (board[to] ? values[board[to][1]] * 10 - values[piece[1]] : 0)
        : evaluate(boardAfter, side) + (inCheck(boardAfter, opposite(side)) ? 26 : 0);
      result.push({ from, to, board: boardAfter, value });
    }
  }
  return result.sort((a, b) => b.value - a.value);
}

// Iterative deepening keeps a complete legal fallback even when the server's
// per-turn search budget runs out. No new rules or external engine required.
const timeUp = Symbol('search budget');
function negamax(board, side, depth, alpha, beta, deadline, ply) {
  if (performance.now() >= deadline) throw timeUp;
  if (depth === 0) return evaluate(board, side);
  const options = moves(board, side, true);
  if (!options.length) return -mate + ply; // checkmate or stalemate both lose
  let best = -Infinity;
  for (const option of options) {
    const value = -negamax(option.board, opposite(side), depth - 1, -beta, -alpha, deadline, ply + 1);
    best = Math.max(best, value);
    alpha = Math.max(alpha, value);
    if (alpha >= beta) break;
  }
  return best;
}

export function chooseXiangqiBotAction({ seat, difficulty, view, random = Math.random }) {
  if (!view?.board) return null;
  const base = { id: view.id, version: view.version };
  if (view.offer && view.offer.from !== seat) {
    // Always cooperate with practice undo; decline draw while materially ahead.
    return { ...base, type: view.offer.kind === 'undo' || evaluate(view.board, seat) <= 100 ? 'accept' : 'decline' };
  }
  if (view.turn !== seat) return null;
  const level = normalizeBotDifficulty(difficulty);
  const candidates = moves(view.board, seat);
  if (!candidates.length) return null;
  const deadline = performance.now() + (level === 'hard' ? 230 : 140);
  const reversal = view.history?.filter(move => sideOf(move.piece) === seat).at(-1);
  const penalty = move => reversal?.to === move.from && reversal?.from === move.to ? 16 : 0;
  for (const move of candidates) move.value -= penalty(move);
  let ranked = candidates.sort((a, b) => b.value - a.value);
  const maxDepth = level === 'hard' ? 3 : level === 'standard' ? 2 : 1;
  for (let depth = 2; depth <= maxDepth; depth++) {
    try {
      let best = -Infinity;
      const scored = ranked.map(move => {
        // When choosing exactly one move, a root alpha bound lets the
        // opponent refute weaker alternatives without searching every reply.
        const bound = level === 'hard' ? best + penalty(move) : -Infinity;
        const value = -negamax(move.board, opposite(seat), depth - 1, -Infinity, -bound, deadline, 1) - penalty(move);
        best = Math.max(best, value);
        return { ...move, value };
      });
      ranked = scored.sort((a, b) => b.value - a.value);
    } catch (error) {
      if (error !== timeUp) throw error;
      break;
    }
  }
  const spread = level === 'easy' ? 100 : level === 'standard' ? 16 : 0;
  const limit = level === 'easy' ? 7 : level === 'standard' ? 2 : 1;
  const pool = ranked.filter(move => move.value >= ranked[0].value - spread).slice(0, limit);
  const chosen = pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))];
  return { ...base, type: 'move', from: chosen.from, to: chosen.to };
}
