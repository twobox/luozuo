import { randomInt } from 'node:crypto';

export const width = 8;
export const mineCount = 10;
export const seats = [
  { id: 'red', label: '红方', detail: '先手' },
  { id: 'blue', label: '蓝方', detail: '后手' },
];

const size = width * width;
const neighbors = index => {
  const x = index % width;
  const y = Math.floor(index / width);
  const result = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < width && ny >= 0 && ny < width) result.push(ny * width + nx);
  }
  return result;
};

function makeBoard() {
  const mines = new Set();
  while (mines.size < mineCount) mines.add(randomInt(size));
  return Array.from({ length: size }, (_, index) => ({
    mine: mines.has(index), adjacent: 0, revealed: false, owner: null, exploded: false,
  })).map((cell, index, board) => ({
    ...cell, adjacent: neighbors(index).filter(neighbor => board[neighbor].mine).length,
  }));
}

export function createState() {
  return {
    id: globalThis.crypto.randomUUID(), version: 0,
    board: makeBoard(), turn: seats[0].id, scores: { red: 0, blue: 0 },
    safeRevealed: 0, moves: 0, last: null,
  };
}

export function view(state, _seat, result) {
  return {
    id: state.id, version: state.version, turn: result ? null : state.turn,
    scores: state.scores, safeRevealed: state.safeRevealed, safeTotal: size - mineCount,
    moves: state.moves, last: state.last,
    board: state.board.map(cell => result || cell.revealed
      ? { adjacent: cell.adjacent, mine: cell.mine, revealed: result ? true : cell.revealed, owner: cell.owner, exploded: cell.exploded }
      : { revealed: false }),
  };
}

function reveal(state, seat, index) {
  if (state.turn !== seat) throw new Error('还没轮到你揭开');
  if (!Number.isInteger(index) || index < 0 || index >= size) throw new Error('请选择棋盘上的方格');
  if (state.board[index].revealed) throw new Error('这个方格已经揭开');

  const board = state.board.map(cell => ({ ...cell }));
  const start = board[index];
  let newlySafe = 0;
  let exploded = false;
  if (start.mine) {
    start.revealed = true;
    start.exploded = true;
    start.owner = seat;
    exploded = true;
  } else {
    const queue = [index];
    const seen = new Set();
    while (queue.length) {
      const current = queue.shift();
      if (seen.has(current) || board[current].revealed || board[current].mine) continue;
      seen.add(current);
      board[current].revealed = true;
      board[current].owner = seat;
      newlySafe++;
      if (board[current].adjacent === 0) queue.push(...neighbors(current));
    }
  }
  const scores = { ...state.scores, [seat]: state.scores[seat] + (exploded ? -3 : newlySafe) };
  const safeRevealed = state.safeRevealed + newlySafe;
  const next = seats[0].id === seat ? seats[1].id : seats[0].id;
  const result = safeRevealed === size - mineCount
    ? scores.red === scores.blue ? { reason: 'draw' } : { winner: scores.red > scores.blue ? 'red' : 'blue', reason: 'score' }
    : null;
  return {
    state: { ...state, board, scores, safeRevealed, moves: state.moves + 1, turn: result ? null : next,
      last: { index, seat, exploded, newlySafe } },
    result,
  };
}

export function play(state, seat, action) {
  if (action?.id !== state.id || action.version !== state.version) throw new Error('棋局已更新，请重试');
  if (action.type !== 'reveal') throw new Error('请选择一个方格');
  const next = reveal(state, seat, action.index);
  return { ...next, state: { ...next.state, version: state.version + 1 } };
}

export function turnLimit() {
  return 20_000;
}

export function onTimeout(state) {
  const index = state.board.findIndex(cell => !cell.revealed);
  return play(state, state.turn, { id: state.id, version: state.version, type: 'reveal', index });
}

export function forfeit(_state, seat) {
  return { winner: seat === 'red' ? 'blue' : 'red', reason: 'forfeit' };
}
