const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];
const difficultyRank = { easy: 0, standard: 1, hard: 2 };

function lineLength(board, index, side, dx, dy) {
  const x = index % 15;
  const y = Math.floor(index / 15);
  let total = 1;
  for (const sign of [-1, 1]) {
    let nextX = x + sign * dx;
    let nextY = y + sign * dy;
    while (nextX >= 0 && nextX < 15 && nextY >= 0 && nextY < 15 &&
      board[nextY * 15 + nextX] === side) {
      total += 1;
      nextX += sign * dx;
      nextY += sign * dy;
    }
  }
  return total;
}

function candidates(board) {
  const occupied = board.flatMap((value, index) => value ? [index] : []);
  if (!occupied.length) return [112];
  const result = new Set();
  for (const index of occupied) {
    const x = index % 15;
    const y = Math.floor(index / 15);
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const nextX = x + dx;
        const nextY = y + dy;
        const next = nextY * 15 + nextX;
        if (nextX >= 0 && nextX < 15 && nextY >= 0 && nextY < 15 && !board[next]) result.add(next);
      }
    }
  }
  return [...result];
}

function createsFive(board, index, side) {
  board[index] = side;
  const winning = directions.some(([dx, dy]) => lineLength(board, index, side, dx, dy) >= 5);
  board[index] = null;
  return winning;
}

function immediateMove(state, side, options) {
  for (const index of options) {
    if (createsFive(state.board, index, side)) return index;
  }
  return null;
}

function score(state, side, index, difficulty) {
  const board = state.board.slice();
  board[index] = side;
  const opponent = side === 'black' ? 'white' : 'black';
  let value = 0;
  for (const [dx, dy] of directions) value += lineLength(board, index, side, dx, dy) ** 3 * 10;
  board[index] = opponent;
  for (const [dx, dy] of directions) value += lineLength(board, index, opponent, dx, dy) ** 3 * 8;
  board[index] = null;
  const x = index % 15;
  const y = Math.floor(index / 15);
  value += (7 - Math.abs(x - 7)) + (7 - Math.abs(y - 7));
  if (difficulty === 'easy') value += Math.random() * 80;
  if (difficulty === 'hard') value += lineLength(board, index, side, 1, 0) * 2;
  return value;
}

export function difficultyName(difficulty) {
  return difficulty === 'hard' ? '挑战' : difficulty === 'easy' ? '休闲' : '标准';
}

export function chooseMove(state, side, difficulty = 'standard') {
  const options = candidates(state.board);
  const winning = immediateMove(state, side, options);
  if (winning !== null) return winning;
  const opponent = side === 'black' ? 'white' : 'black';
  const blocking = immediateMove(state, opponent, options);
  if (blocking !== null) return blocking;
  const ranked = options
    .map(index => ({ index, value: score(state, side, index, difficulty) }))
    .sort((a, b) => b.value - a.value);
  const poolSize = difficulty === 'easy' ? Math.min(5, ranked.length) : difficulty === 'hard' ? 1 : Math.min(2, ranked.length);
  return ranked[Math.floor(Math.random() * poolSize)].index;
}

export function botAction(view, seat, difficulty) {
  if (view.offer && view.offer.from !== seat) return { type: 'accept', id: view.id, version: view.version };
  return { type: 'move', id: view.id, version: view.version, index: chooseMove(view, seat, difficulty) };
}

export function supportedDifficulty(value) {
  return Object.hasOwn(difficultyRank, value) ? value : 'standard';
}
