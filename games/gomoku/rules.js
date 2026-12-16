export const size = 15;
export const seats = [
  { id: 'black', label: '黑棋', detail: '先手' },
  { id: 'white', label: '白棋', detail: '后手' },
];

export function createState() {
  return {
    id: globalThis.crypto.randomUUID(), version: 0,
    board: Array(size * size).fill(null), turn: 'black', moves: 0, last: null, line: [],
    history: [], offer: null, notice: null,
  };
}

export function view({ history, ...state }) {
  return state;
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

function place(state, seat, action) {
  if (state.offer) throw new Error('请先处理悔棋请求');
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
    state: {
      ...state, board, line, moves, last: index, turn: result ? null : seat === 'black' ? 'white' : 'black',
      history: [...state.history, index], notice: null,
    },
    result,
  };
}

export function canUndo(state, seat) {
  return Boolean(state.turn) && state.moves >= (state.turn === seat ? 2 : 1);
}

function requestUndo(state, seat) {
  if (state.offer) throw new Error('请先处理悔棋请求');
  if (!canUndo(state, seat)) throw new Error('你还没有可悔的棋');
  return { ...state, offer: { from: seat }, notice: null };
}

function answerUndo(state, seat, type) {
  const { offer } = state;
  if (!offer || (type === 'cancel' ? offer.from !== seat : offer.from === seat)) {
    throw new Error('当前没有可处理的悔棋请求');
  }
  const answered = { ...state, offer: null, notice: type };
  if (type !== 'accept') return answered;

  const count = state.turn === offer.from ? 2 : 1;
  const board = state.board.slice();
  for (const index of state.history.slice(-count)) board[index] = null;
  const history = state.history.slice(0, -count);
  return { ...answered, board, history, moves: history.length, last: history.at(-1) ?? null, turn: offer.from };
}

export function play(state, seat, action) {
  if (!state.turn) throw new Error('棋局已结束');
  const { type, id, version } = action ?? {};
  // The original client sends only the intersection index.
  if ((type !== undefined || id !== undefined || version !== undefined) && (id !== state.id || version !== state.version)) {
    throw new Error('棋局已更新，请重试');
  }
  let next;
  switch (type) {
    case undefined:
    case 'move':
      next = place(state, seat, action);
      break;
    case 'undo':
      next = { state: requestUndo(state, seat), result: null };
      break;
    case 'accept':
    case 'decline':
    case 'cancel':
      next = { state: answerUndo(state, seat, type), result: null };
      break;
    default:
      throw new Error('无效的五子棋操作');
  }
  return { ...next, state: { ...next.state, version: state.version + 1 } };
}

export function forfeit(_state, seat) {
  return { winner: seat === 'black' ? 'white' : 'black', reason: 'forfeit' };
}
