// Standard Sternhalma board coordinates use cube coordinates on a hexagonal grid.
const sqrt3 = Math.sqrt(3);
const centerRadius = 4;
const campSeed = [];

for (let depth = 1; depth <= 4; depth++) {
  const c = -centerRadius - depth;
  for (let a = depth; a <= centerRadius; a++) {
    campSeed.push([a, -a - c, c]);
  }
}

const permutations = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2],
  [1, 2, 0], [2, 0, 1], [2, 1, 0],
];
const key = ([a, b, c]) => a + ',' + b + ',' + c;
const central = [];
for (let a = -centerRadius; a <= centerRadius; a++) {
  for (let b = -centerRadius; b <= centerRadius; b++) {
    const c = -a - b;
    if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) <= centerRadius) central.push([a, b, c]);
  }
}
const campCoordinates = [];
const campKeys = new Set();
for (const source of [campSeed, campSeed.map(([a, b, c]) => [-a, -b, -c])]) {
  for (const permutation of permutations) {
    const camp = source.map(coordinate => permutation.map(index => coordinate[index]));
    const signature = camp.map(key).sort().join('|');
    if (campKeys.has(signature)) continue;
    campKeys.add(signature);
    campCoordinates.push(camp);
  }
}

const coordinateKeys = new Set(central.map(key));
for (const camp of campCoordinates) for (const coordinate of camp) coordinateKeys.add(key(coordinate));
const coordinates = [...coordinateKeys].map(value => value.split(',').map(Number));
const pixels = coordinates.map(([a, , c]) => ({ x: sqrt3 * (a + c / 2), y: 1.5 * c }));
const minX = Math.min(...pixels.map(point => point.x));
const maxX = Math.max(...pixels.map(point => point.x));
const minY = Math.min(...pixels.map(point => point.y));
const maxY = Math.max(...pixels.map(point => point.y));

export const positions = coordinates
  .map((coordinate, index) => ({
    coordinate,
    left: (pixels[index].x - minX) / (maxX - minX) * 100,
    top: (pixels[index].y - minY) / (maxY - minY) * 100,
  }))
  .sort((a, b) => a.top - b.top || a.left - b.left);

const indexByCoordinate = new Map(positions.map((position, index) => [key(position.coordinate), index]));
const campIndices = campCoordinates.map(camp => camp.map(coordinate => indexByCoordinate.get(key(coordinate))));
const campByIndex = new Map(campIndices.flatMap((camp, index) => camp.map(position => [position, index])));

export const size = positions.length;
export const playable = positions.map((_, index) => index);
export const seats = [
  { id: 'red', label: '红方', detail: '向上' }, { id: 'yellow', label: '黄方', detail: '向右下' },
  { id: 'green', label: '绿方', detail: '向左下' }, { id: 'blue', label: '蓝方', detail: '向下' },
  { id: 'purple', label: '紫方', detail: '向左上' }, { id: 'orange', label: '橙方', detail: '向右上' },
];
export const minPlayers = 2;
export const campNames = ['red', 'yellow', 'green', 'blue', 'purple', 'orange'];

const directions = [
  [-1, 1, 0], [0, 1, -1], [-1, 0, 1],
  [1, 0, -1], [0, -1, 1], [1, -1, 0],
];
export const connections = positions.flatMap((position, index) => directions.map(direction => {
  const target = position.coordinate.map((value, coordinate) => value + direction[coordinate]);
  const targetIndex = indexByCoordinate.get(key(target));
  return targetIndex !== undefined && targetIndex > index ? [index, targetIndex] : null;
}).filter(Boolean));
const oppositeCamp = seat => (seats.findIndex(item => item.id === seat) + 3) % seats.length;
const positionIndex = coordinate => indexByCoordinate.get(key(coordinate));
const coordinateAt = index => positions[index]?.coordinate;
const directionMatch = (delta, multiplier = 1) => directions.some(direction =>
  direction.every((value, index) => delta[index] === value * multiplier),
);

export function createState() {
  return { id: globalThis.crypto.randomUUID(), version: 0, board: Array(size).fill(null), turn: null,
    players: [], moves: 0, selected: null, last: null, lastPath: [], jumpCount: 0, jumping: false,
    turnOrigin: null, recentTurns: {}, notice: null };
}

export function setup(state, players) {
  const chosen = players?.filter(player => seats.some(seat => seat.id === player)).slice(0, 6);
  if (!chosen || chosen.length < minPlayers) throw new Error('跳棋需要至少两名玩家');
  const board = Array(size).fill(null);
  chosen.forEach(seat => campIndices[seats.findIndex(item => item.id === seat)].forEach(index => { board[index] = seat; }));
  return { ...state, board, players: chosen, turn: chosen[0], selected: null, last: null, lastPath: [], jumpCount: 0, jumping: false,
    turnOrigin: null, recentTurns: {} };
}

export function view(state) { return state; }

function isJump(board, from, to) {
  const start = coordinateAt(from);
  const end = coordinateAt(to);
  if (!start || !end || board[from] == null || board[to] != null) return false;
  const delta = end.map((value, index) => value - start[index]);
  if (!directionMatch(delta, 2)) return false;
  const middle = start.map((value, index) => value + delta[index] / 2);
  const middleIndex = positionIndex(middle);
  return middleIndex !== undefined && board[middleIndex] != null;
}

function canReach(board, from, to) {
  const start = coordinateAt(from);
  const end = coordinateAt(to);
  if (!start || !end || board[from] == null || board[to] != null) return false;
  const delta = end.map((value, index) => value - start[index]);
  return directionMatch(delta) || isJump(board, from, to);
}

export function legalTargets(board, from) {
  return playable.filter(to => canReach(board, from, to));
}

export function jumpTargets(board, from) {
  return playable.filter(to => isJump(board, from, to));
}

export function hasLegalMove(board, seat) {
  return board.some((piece, index) => piece === seat && legalTargets(board, index).length > 0);
}

export function inGoal(index, seat) {
  return campIndices[oppositeCamp(seat)].includes(index);
}

const nextSeat = (state, seat) => state.players[(state.players.indexOf(seat) + 1) % state.players.length];

// Bounded per-camp history lets automated players avoid repeating reversals
// across turns without restricting any of the human player's legal moves.
function recordTurn(state, seat, from, to) {
  const recent = state.recentTurns ?? {};
  return { ...recent, [seat]: [...(recent[seat] ?? []), { from, to }].slice(-6) };
}

// Let each hop's existing 230ms animation finish before the bot's next hop.
export function botDelay(state) { return state.jumping ? 360 : 650; }

export function play(state, seat, action = {}) {
  if (!state.players.includes(seat)) throw new Error('你没有入座');
  if (state.turn !== seat) throw new Error('还没轮到你');
  if (action.id !== state.id || action.version !== state.version) throw new Error('棋局已更新，请重试');
  if (action.type === 'end-jump') {
    if (!state.jumping || state.last == null) throw new Error('当前没有可以结束的连续跳跃');
    return {
      state: {
        ...state,
        turn: nextSeat(state, seat),
        jumping: false,
        turnOrigin: null,
        recentTurns: recordTurn(state, seat, state.turnOrigin ?? state.lastPath?.[0] ?? state.last, state.last),
        version: state.version + 1,
      },
      result: null,
    };
  }
  if (action.type === 'pass') {
    // A completely blocked seat must not freeze a multiplayer match. Passing
    // is never allowed while a legal move exists or during an active chain.
    if (state.jumping || hasLegalMove(state.board, seat)) throw new Error('当前还有可走的棋子，不能跳过回合');
    return { state: { ...state, turn: nextSeat(state, seat), turnOrigin: null, version: state.version + 1 }, result: null };
  }
  if (action.type !== 'move' || !Number.isInteger(action.from) || !Number.isInteger(action.to)) throw new Error('请选择合法的移动');
  if (state.jumping && action.from !== state.last) throw new Error('连续跳跃必须使用同一枚棋子');
  if (state.board[action.from] !== seat || !canReach(state.board, action.from, action.to)) throw new Error('不能这样移动棋子');
  if (state.jumping && !isJump(state.board, action.from, action.to)) throw new Error('连续跳跃期间只能继续跳跃');
  const board = state.board.slice(); board[action.from] = null; board[action.to] = seat;
  const won = state.players.every(player => state.board.every((value, index) => value !== player || inGoal(index, player))) ||
    inGoal(action.to, seat) && board.filter((value, index) => value === seat && inGoal(index, seat)).length === campIndices[seats.findIndex(item => item.id === seat)].length;
  const start = coordinateAt(action.from);
  const end = coordinateAt(action.to);
  const delta = end.map((value, index) => value - start[index]);
  const jumping = directionMatch(delta, 2);
  const continueJump = jumping && action.continueJump !== false;
  const next = continueJump ? seat : nextSeat(state, seat);
  // Keep a bounded, authoritative visual trail, including the origin of the last hop.
  // It is presentation data only: revisiting a hole remains legal under the existing rules.
  const lastPath = state.jumping
    ? [...(state.lastPath?.length ? state.lastPath : [action.from]), action.to].slice(-25)
    : [action.from, action.to];
  const jumpCount = jumping ? (state.jumping ? state.jumpCount ?? 0 : 0) + 1 : 0;
  const turnOrigin = state.jumping ? state.turnOrigin ?? state.lastPath?.[0] ?? action.from : action.from;
  const stillJumping = !won && continueJump;
  return { state: { ...state, board, turn: won ? null : next, moves: state.moves + 1, last: action.to,
    lastPath, jumpCount, jumping: stillJumping, turnOrigin: stillJumping ? turnOrigin : null,
    recentTurns: stillJumping ? state.recentTurns ?? {} : recordTurn(state, seat, turnOrigin, action.to),
    version: state.version + 1 }, result: won ? { winner: seat, reason: 'win' } : null };
}

export function forfeit(state, seat) { return { winner: state.players.find(player => player !== seat), reason: 'forfeit' }; }

export function campFor(index) { return campByIndex.get(index); }
