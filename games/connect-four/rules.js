export const columns = 7;
export const rows = 6;
export const seats = [
  { id: 'red', label: '红方', detail: '先手' },
  { id: 'yellow', label: '黄方', detail: '后手' },
];
export const otherSide = side => side === 'red' ? 'yellow' : 'red';
const validSide = side => side === 'red' || side === 'yellow';

export function openingBoard() { return Array(columns * rows).fill(null); }

// The top row is index 0; discs fall to the lowest free position.
export function landingIndex(board, column) {
  if (!Number.isInteger(column) || column < 0 || column >= columns) return -1;
  for (let row = rows - 1; row >= 0; row--) {
    const i = row * columns + column;
    if (board[i] === null) return i;
  }
  return -1;
}

export function legalColumns(board) {
  return Array.from({ length: columns }, (_, column) => column).filter(column => landingIndex(board, column) >= 0);
}

export function winningLine(board, index, side) {
  if (!validSide(side) || board[index] !== side) return [];
  const x = index % columns, y = Math.floor(index / columns);
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const left = [], right = [];
    for (const [sign, line] of [[-1, left], [1, right]]) {
      for (let nx = x + dx * sign, ny = y + dy * sign;
        nx >= 0 && nx < columns && ny >= 0 && ny < rows;
        nx += dx * sign, ny += dy * sign) {
        const i = ny * columns + nx;
        if (board[i] !== side) break;
        line.push(i);
      }
    }
    if (left.length + right.length + 1 >= 4) return [...left.reverse(), index, ...right];
  }
  return [];
}

export function dropDisc(board, side, column) {
  if (!validSide(side)) throw new Error('无效座位');
  const index = landingIndex(board, column);
  if (index < 0) throw new Error('请选择尚未填满的一列');
  const next = board.slice();
  next[index] = side;
  return { board: next, index, line: winningLine(next, index, side) };
}

export function createState() {
  return { id: globalThis.crypto.randomUUID(), version: 0, board: openingBoard(), turn: 'red',
    moves: 0, last: null, line: [] };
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
  if (action.type !== 'drop') throw new Error('无效的四子棋操作');
  const { board, index, line } = dropDisc(state.board, seat, action.column);
  const result = line.length ? { winner: seat, reason: 'win' } : legalColumns(board).length ? null : { reason: 'draw' };
  return { state: { ...state, board, line, last: index,
    moves: state.moves + 1, version: state.version + 1, turn: result ? null : otherSide(seat) }, result };
}

export function forfeit(_state, seat) {
  if (!validSide(seat)) throw new Error('无效座位');
  return { winner: otherSide(seat), reason: 'forfeit' };
}
