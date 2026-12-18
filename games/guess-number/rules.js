import { randomInt } from 'node:crypto';

export const seats = Array.from({ length: 2 }, (_, index) => ({
  id: 'seat' + (index + 1), label: (index + 1) + '号位', detail: '轮流猜数',
}));

const seatIds = seats.map(seat => seat.id);
const nextSeat = seat => seatIds[(seatIds.indexOf(seat) + 1) % seatIds.length];

export function createState() {
  return {
    id: globalThis.crypto.randomUUID(), version: 0,
    target: randomInt(1, 101), min: 1, max: 100, turn: seatIds[0], guesses: [],
    last: null,
  };
}

export function view(state, _seat, result) {
  const { target, ...publicState } = state;
  return { ...publicState, target: result ? target : null };
}

function guess(state, seat, value) {
  if (state.turn !== seat) throw new Error('还没轮到你猜');
  if (!Number.isInteger(value) || value < state.min || value > state.max) {
    throw new Error('请输入当前范围内的整数');
  }
  const hint = value === state.target ? 'correct' : value < state.target ? 'higher' : 'lower';
  const guesses = [...state.guesses, { seat, value, hint }];
  if (hint === 'correct') {
    return { state: { ...state, guesses, turn: null, last: guesses.at(-1) }, result: { winner: seat, reason: 'correct', target: state.target } };
  }
  const next = hint === 'higher'
    ? { min: Math.max(state.min, value + 1) }
    : { max: Math.min(state.max, value - 1) };
  return {
    state: { ...state, ...next, turn: nextSeat(seat), guesses, last: guesses.at(-1) },
    result: null,
  };
}

export function play(state, seat, action) {
  if (action?.id !== state.id || action.version !== state.version) throw new Error('棋局已更新，请重试');
  if (action.type !== 'guess') throw new Error('请输入一个数字');
  const next = guess(state, seat, action.value);
  return { ...next, state: { ...next.state, version: state.version + 1 } };
}

export function turnLimit() {
  return 20_000;
}

export function onTimeout(state) {
  const value = Math.floor((state.min + state.max) / 2);
  return play(state, state.turn, { id: state.id, version: state.version, type: 'guess', value });
}

export function forfeit(state, seat) {
  const winner = nextSeat(seat);
  return { winner, reason: 'forfeit' };
}
