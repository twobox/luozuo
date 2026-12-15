export const size = 15;
export const seats = [
  { id: 'black', label: '黑棋', detail: '先手' },
  { id: 'white', label: '白棋', detail: '后手' },
];

export function createState() {
  return { board: Array(size * size).fill(null), turn: 'black', moves: 0, last: null, line: [] };
}

export function rematchPlayers(previousPlayers, currentPlayers) {
  if (!previousPlayers || !previousPlayers.every(player => currentPlayers.includes(player))) {
    return currentPlayers;
  }
  return [previousPlayers[1], previousPlayers[0]];
}

const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];

function winningLine(board, x, y, side) {
  for (const [dx, dy] of directions) {
    const before = [];
    const after = [];
    for (const [sign, line] of [[-1, before], [1, after]]) {
      let nextX = x + sign * dx;
      let nextY = y + sign * dy;
      while (nextX >= 0 && nextX < size && nextY >= 0 && nextY < size) {
        const index = nextY * size + nextX;
        if (board[index] !== side) break;
        line.push(index);
        nextX += sign * dx;
        nextY += sign * dy;
      }
    }
    if (before.length + after.length + 1 >= 5) return [...before.reverse(), y * size + x, ...after];
  }
  return [];
}

export function play(state, seat, action) {
  if (state.turn !== seat) throw new Error('还没轮到你落子');
  const index = action?.index;
  if (!Number.isInteger(index) || index < 0 || index >= state.board.length) {
    throw new Error('请选择棋盘上的交叉点');
  }
  if (state.board[index]) throw new Error('这里已经有棋子');
  const board = state.board.slice();
  board[index] = seat;
  const line = winningLine(board, index % size, Math.floor(index / size), seat);
  const moves = state.moves + 1;
  const result = line.length ? { winner: seat, reason: 'win' } : moves === board.length ? { reason: 'draw' } : null;
  return {
    state: { board, line, moves, last: index, turn: result ? null : seat === 'black' ? 'white' : 'black' },
    result,
  };
}

export function forfeit(_state, seat) {
  return { winner: seat === 'black' ? 'white' : 'black', reason: 'forfeit' };
}
