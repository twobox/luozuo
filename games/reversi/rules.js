// Black plays first on an 8×8 board; only moves that capture discs are legal.
export const size = 8;
export const seats = [
  { id: 'black', label: '黑棋', detail: '先手' },
  { id: 'white', label: '白棋', detail: '后手' },
];
const directions = [-1, 0, 1].flatMap(dy => [-1, 0, 1].filter(dx => dx || dy).map(dx => [dx, dy]));
export const otherSide = side => side === 'black' ? 'white' : 'black';
const validSide = side => side === 'black' || side === 'white';

export function openingBoard() {
  const board = Array(size * size).fill(null);
  board[27] = board[36] = 'white';
  board[28] = board[35] = 'black';
  return board;
}

export function flipsFor(board, side, index) {
  if (!validSide(side) || !Number.isInteger(index) || index < 0 || index >= size * size || board[index] !== null) return [];
  const x = index % size, y = Math.floor(index / size);
  const opponent = otherSide(side);
  const flips = [];
  for (const [dx, dy] of directions) {
    let nx = x + dx, ny = y + dy;
    const row = [];
    while (nx >= 0 && nx < size && ny >= 0 && ny < size) {
      const next = ny * size + nx;
      if (board[next] === opponent) row.push(next);
      else {
        if (board[next] === side && row.length) flips.push(...row);
        break;
      }
      nx += dx; ny += dy;
    }
  }
  return flips;
}

export function legalMoves(board, side) {
  if (!validSide(side)) return [];
  const moves = [];
  for (let i = 0; i < board.length; i++) if (flipsFor(board, side, i).length) moves.push(i);
  return moves;
}

export function discCounts(board) {
  return board.reduce((counts, side) => {
    if (validSide(side)) counts[side]++;
    return counts;
  }, { black: 0, white: 0 });
}

export function placeDisc(board, side, index) {
  const flipped = flipsFor(board, side, index);
  if (!flipped.length) throw new Error('必须选择能翻转对方棋子的位置');
  const next = board.slice();
  next[index] = side;
  for (const i of flipped) next[i] = side;
  return { board: next, flipped };
}

export function createState() {
  return { id: globalThis.crypto.randomUUID(), version: 0, board: openingBoard(), moves: 0,
    turn: 'black', last: null, flipped: [], skipped: null };
}

export function view(state) { return state; }

export function rematchPlayers(previous, current) {
  return previous?.length === 2 && previous.every(player => current.includes(player))
    ? [previous[1], previous[0]] : current;
}

export function play(state, seat, action) {
  if (!state.turn) throw new Error('棋局已结束');
  if (action?.id !== state.id || action?.version !== state.version) throw new Error('棋局已更新，请重试');
  if (!validSide(seat) || state.turn !== seat) throw new Error('还没轮到你落子');
  if (action.type !== 'move') throw new Error('无效的黑白棋操作');
  const { board, flipped } = placeDisc(state.board, seat, action.index);
  const opponent = otherSide(seat);
  let turn = null;
  let skipped = null;
  let result = null;
  if (legalMoves(board, opponent).length) turn = opponent;
  else if (legalMoves(board, seat).length) { turn = seat; skipped = opponent; }
  else {
    const counts = discCounts(board);
    result = counts.black === counts.white
      ? { reason: 'draw', counts }
      : { winner: counts.black > counts.white ? 'black' : 'white', reason: 'win', counts };
  }
  return { state: { ...state, board, turn, skipped, last: action.index, flipped, moves: state.moves + 1,
    version: state.version + 1 }, result };
}

export function forfeit(state, seat) {
  if (!validSide(seat)) throw new Error('无效座位');
  return { winner: otherSide(seat), reason: 'forfeit', counts: discCounts(state.board) };
}
