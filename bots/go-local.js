import { normalizeBotDifficulty } from '../shared/bots.js';
import { around, group, play, size } from '../games/go/rules.js';

const opponent = seat => seat === 'black' ? 'white' : 'black';
const center = (size - 1) / 2;
function distance(a, b) {
  return Math.abs(a % size - b % size) + Math.abs(Math.floor(a / size) - Math.floor(b / size));
}

// The bot sees only the normal player view. The game's own play() validates
// all chosen moves, including suicide and ko, before returning an action.
export function chooseGoBotAction({ seat, difficulty, view, random = Math.random }) {
  if (!view?.board || view.turn !== seat) return null;
  const { board } = view;
  const base = { id: view.id, version: view.version };
  const level = normalizeBotDifficulty(difficulty);
  const enemy = opponent(seat);
  const own = [], other = [], groups = new Map();
  board.forEach((stone, index) => {
    if (!stone) return;
    (stone === seat ? own : other).push(index);
    if (!groups.has(index)) {
      const info = group(board, index);
      for (const point of info.stones) groups.set(point, info);
    }
  });
  const options = [];
  for (let index = 0; index < board.length; index++) {
    if (board[index] || view.ko === index) continue;
    const neighbors = around(index);
    // An enclosed one-point eye is not a useful move.
    if (neighbors.every(point => board[point] === seat)) continue;
    const adjacentOwn = new Set(neighbors.filter(point => board[point] === seat).map(point => groups.get(point)));
    const adjacentOther = new Set(neighbors.filter(point => board[point] === enemy).map(point => groups.get(point)));
    let capture = 0, rescue = 0, attack = 0;
    for (const info of adjacentOther) {
      if (info.liberties.size === 1) capture += info.stones.length;
      else if (info.liberties.size === 2) attack += info.stones.length;
    }
    for (const info of adjacentOwn) if (info.liberties.size === 1) rescue += info.stones.length;
    const ownDist = own.length ? Math.min(...own.map(point => distance(point, index))) : 8;
    const enemyDist = other.length ? Math.min(...other.map(point => distance(point, index))) : 8;
    const x = index % size, y = Math.floor(index / size);
    const edge = Math.min(x, size - 1 - x, y, size - 1 - y);
    const star = Math.min(...[3, 9, 15].flatMap(a => [3, 9, 15].map(b => distance(index, a * size + b))));
    const tactical = capture * 55 + rescue * (level === 'hard' ? 23 : 15) + attack * (level === 'hard' ? 5 : 3);
    // Prefer corners and third/fourth lines in the opening, contest open
    // areas rather than filling our already-surrounded territory.
    const opening = Math.max(0, 12 - star * 2) + (edge === 2 || edge === 3 ? 6 : 0);
    const connected = adjacentOwn.size > 1 ? 5 : 0;
    const territory = ownDist <= 2 && enemyDist >= ownDist + 4 ? 22 : 0;
    const spread = Math.min(ownDist, enemyDist, 5) * 3;
    const centerBias = Math.abs(x - center) + Math.abs(y - center);
    const score = tactical + opening + connected + spread - territory - (edge === 0 ? 8 : 0) + centerBias * .08;
    options.push({ index, score, capture, rescue });
  }
  options.sort((a, b) => b.score - a.score);
  const pool = [];
  const count = level === 'easy' ? 6 : level === 'standard' ? 3 : 1;
  for (const option of options) {
    // Once the game has developed, do not spend turns filling safe territory.
    if (board.length - own.length - other.length < 130 && option.score < 10 && !option.capture && !option.rescue) break;
    if (pool.length && option.score < pool[0].score - (level === 'easy' ? 12 : 4)) break;
    const action = { ...base, type: 'move', index: option.index };
    try {
      const next = play({ ...view, history: [] }, seat, action).state;
      const liberties = group(next.board, option.index).liberties.size;
      if (liberties === 1 && !option.capture && !option.rescue && level !== 'easy') continue;
      pool.push(action);
      if (pool.length >= count) break;
    } catch { /* illegal point, try another */ }
  }
  return pool.length ? pool[Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)))] : { ...base, type: 'pass' };
}
