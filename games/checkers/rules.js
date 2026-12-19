// Chinese checkers on a 17 by 17 star board. Coordinates are row/column pairs.
export const size = 17;
export const seats = [
  { id: 'red', label: '红方', detail: '向下' }, { id: 'yellow', label: '黄方', detail: '向左下' },
  { id: 'green', label: '绿方', detail: '向左上' }, { id: 'blue', label: '蓝方', detail: '向上' },
  { id: 'purple', label: '紫方', detail: '向右上' }, { id: 'orange', label: '橙方', detail: '向右下' },
];
export const minPlayers = 2;
const dirs = [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0]];
const key = (r, c) => r * size + c;
const inRange = (r, c) => r >= 0 && r < size && c >= 0 && c < size;
export const cells = Array.from({ length: size * size }, (_, i) => i).filter(i => {
  const r = Math.floor(i / size), c = i % size;
  return Math.abs(r - 8) <= 4 && Math.abs(c - 8) <= 4 && Math.abs(r - 8) + Math.abs(c - 8) <= 6;
});
const cellSet = new Set(cells);
const triangles = [
  [[0, 8], [1, 7], [1, 8], [1, 9], [2, 6], [2, 7], [2, 8], [2, 9], [2, 10], [3, 7]],
  [[8, 0], [7, 1], [8, 1], [9, 1], [6, 2], [7, 2], [8, 2], [9, 2], [10, 2], [9, 3]],
  [[16, 8], [15, 7], [15, 8], [15, 9], [14, 6], [14, 7], [14, 8], [14, 9], [14, 10], [13, 7]],
  [[8, 16], [7, 15], [8, 15], [9, 15], [6, 14], [7, 14], [8, 14], [9, 14], [10, 14], [9, 13]],
  [[0, 8], [1, 8], [2, 8]], [[14, 8], [15, 8], [16, 8], [13, 7]],
];
// Keep the familiar six 10-hole camps, adding camp holes to the star mask.
triangles.flat().forEach(([r, c]) => cellSet.add(key(r, c)));
for (const [r, c] of [[4, 7], [4, 8], [4, 9], [5, 6], [5, 7], [5, 8], [5, 9], [5, 10], [11, 6], [11, 7], [11, 8], [11, 9], [11, 10], [12, 7], [12, 8], [12, 9], [6, 5], [6, 6], [6, 10], [6, 11], [7, 5], [7, 11], [9, 5], [9, 11], [10, 5], [10, 6], [10, 10], [10, 11]]) cellSet.add(key(r, c));
// The standard Chinese-checkers board has 121 holes. Fill the central hex deterministically.
for (let radius = 0; cellSet.size < 121 && radius < size; radius++) {
  for (let r = 8 - radius; r <= 8 + radius && cellSet.size < 121; r++) {
    for (let c = 8 - radius; c <= 8 + radius && cellSet.size < 121; c++) {
      if (r >= 0 && r < size && c >= 0 && c < size) cellSet.add(key(r, c));
    }
  }
}
export const playable = [...cellSet].sort((a, b) => a - b);
const camps = [triangles[0], triangles[1], triangles[2], triangles[3], triangles[4], triangles[5]];
const campFor = seat => camps[seats.findIndex(s => s.id === seat) % camps.length];
const opposite = seat => seats[(seats.findIndex(s => s.id === seat) + 3) % seats.length].id;

export function createState() {
  return { id: globalThis.crypto.randomUUID(), version: 0, board: Array(size * size).fill(null), turn: null,
    players: [], moves: 0, selected: null, last: null, notice: null };
}
export function setup(state, players) {
  const chosen = players?.filter(p => seats.some(s => s.id === p)).slice(0, 6);
  if (!chosen || chosen.length < 2) throw new Error('跳棋需要至少两名玩家');
  const board = Array(size * size).fill(null);
  chosen.forEach(seat => campFor(seat).forEach(([r, c]) => { board[key(r, c)] = seat; }));
  return { ...state, board, players: chosen, turn: chosen[0], selected: null };
}
export function view(state) { return state; }
const valid = (i) => Number.isInteger(i) && cellSet.has(i);
function canReach(board, from, to) {
  if (!valid(from) || !valid(to) || board[from] == null || board[to] != null) return false;
  const fr = Math.floor(from / size), fc = from % size, tr = Math.floor(to / size), tc = to % size;
  const dr = tr - fr, dc = tc - fc;
  if (dirs.some(([r, c]) => dr === r && dc === c)) return true;
  if (Math.abs(dr) === 2 || Math.abs(dc) === 2) {
    const mr = fr + dr / 2, mc = fc + dc / 2;
    return valid(key(mr, mc)) && board[key(mr, mc)] != null && dirs.some(([r, c]) => dr === 2 * r && dc === 2 * c);
  }
  return false;
}
function inGoal(index, seat) { return campFor(opposite(seat)).some(([r, c]) => key(r, c) === index); }
export function play(state, seat, action = {}) {
  if (!state.players.includes(seat)) throw new Error('你没有入座');
  if (state.turn !== seat) throw new Error('还没轮到你');
  if (action.id !== state.id || action.version !== state.version) throw new Error('棋局已更新，请重试');
  if (action.type !== 'move' || !valid(action.from) || !valid(action.to)) throw new Error('请选择合法的移动');
  if (state.board[action.from] !== seat || !canReach(state.board, action.from, action.to)) throw new Error('不能这样移动棋子');
  const board = state.board.slice(); board[action.from] = null; board[action.to] = seat;
  const won = state.players.every(p => state.board.every((v, i) => v !== p || inGoal(i, p))) || inGoal(action.to, seat) && board.filter((v, i) => v === seat && inGoal(i, seat)).length === campFor(seat).length;
  const fr = Math.floor(action.from / size), fc = action.from % size;
  const tr = Math.floor(action.to / size), tc = action.to % size;
  const jumping = Math.abs(tr - fr) === 2 || Math.abs(tc - fc) === 2;
  const next = action.continueJump && jumping ? seat : state.players[(state.players.indexOf(seat) + 1) % state.players.length];
  return { state: { ...state, board, turn: won ? null : next, moves: state.moves + 1, last: action.to, version: state.version + 1 }, result: won ? { winner: seat, reason: 'win' } : null };
}
export function forfeit(state, seat) { return { winner: state.players.find(p => p !== seat), reason: 'forfeit' }; }
