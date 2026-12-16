import { notation } from './notation.js';
import {
  hasLegalMove, inCheck, isSquare, legalMove, movedBoard, openingBoard, opposite, sideLabels, sideOf,
} from './board.js';

export const seats = [
  { id: 'red', label: sideLabels.red, detail: '先手', glyph: '帥' },
  { id: 'black', label: sideLabels.black, detail: '后手', glyph: '將' },
];

export function rematchPlayers(previous, current) {
  return previous?.every(player => current.includes(player)) ? previous.slice().reverse() : current;
}

const position = (board, turn) => board.map(piece => piece ?? '..').join('') + turn;
const quietMoveLimit = 120;

export function createState() {
  const board = openingBoard();
  const turn = 'red';
  return {
    id: globalThis.crypto.randomUUID(), version: 0,
    board, turn, history: [], positions: [position(board, turn)], offer: null, notice: null,
  };
}

export function view({ positions, ...state }) {
  return { ...state, moves: state.history.length };
}

function repeatedResult(positions, history) {
  const latest = positions.at(-1);
  const previous = positions.lastIndexOf(latest, positions.length - 2);
  if (previous <= 0) return null;
  const first = positions.lastIndexOf(latest, previous - 1);
  if (first < 0) return null;

  const cycle = history.slice(first);
  const checking = seats.filter(({ id }) => cycle.filter(move => sideOf(move.piece) === id).every(move => move.check));
  return checking.length === 1
    ? { winner: opposite(checking[0].id), reason: 'perpetual-check' }
    : { reason: 'repetition' };
}

function move(state, side, { from, to }) {
  if (state.offer?.kind === 'undo') throw new Error('请先处理悔棋请求');
  if (state.turn !== side) throw new Error('还没轮到你走棋');
  if (!isSquare(from) || !isSquare(to) || sideOf(state.board[from]) !== side) {
    throw new Error('请选择自己的棋子和目标交叉点');
  }
  if (!legalMove(state.board, side, from, to)) throw new Error('这步棋不符合规则');

  const turn = opposite(side);
  const board = movedBoard(state.board, from, to);
  const check = inCheck(board, turn);
  const captured = state.board[to];
  const last = { from, to, piece: state.board[from], captured, check, label: notation(state.board, from, to) };
  const history = [...state.history, last];
  const positions = [...state.positions, position(board, turn)];
  let result = null;
  if (!hasLegalMove(board, turn)) {
    result = { winner: side, reason: check ? 'checkmate' : 'stalemate' };
  } else {
    result = repeatedResult(positions, history);
    if (!result && history.length - 1 - history.findLastIndex(entry => entry.captured) >= quietMoveLimit) {
      result = { reason: 'no-capture' };
    }
  }
  return { state: { ...state, board, turn, history, positions, offer: null, notice: null }, result };
}

export function canUndo(state, side) {
  return state.history.length >= (state.turn === side ? 2 : 1);
}

function undo(state) {
  const turn = state.offer.from;
  const count = state.turn === turn ? 2 : 1;
  const board = state.board.slice();
  for (const { from, to, piece, captured } of state.history.slice(-count).reverse()) {
    board[from] = piece;
    board[to] = captured;
  }
  return { ...state, board, turn, positions: state.positions.slice(0, -count), history: state.history.slice(0, -count) };
}

function offer(state, side, kind) {
  if (state.offer) throw new Error('请先处理当前请求');
  if (kind === 'undo' && !canUndo(state, side)) throw new Error('你还没有可悔的棋');
  return { state: { ...state, offer: { kind, from: side }, notice: null }, result: null };
}

function respond(state, side, type) {
  if (!state.offer || (type === 'cancel' ? state.offer.from !== side : state.offer.from === side)) {
    throw new Error('当前没有可处理的请求');
  }
  const { kind, from } = state.offer;
  const notice = { type, kind, from };
  const next = type === 'accept' && kind === 'undo' ? undo(state) : state;
  const result = type === 'accept' && kind === 'draw' ? { reason: 'agreement' } : null;
  return { state: { ...next, offer: null, notice }, result };
}

export function play(state, side, action) {
  if (action?.id !== state.id || action.version !== state.version) throw new Error('棋局已更新，请重试');
  let next;
  switch (action.type) {
    case 'move':
      next = move(state, side, action);
      break;
    case 'draw':
    case 'undo':
      next = offer(state, side, action.type);
      break;
    case 'accept':
    case 'decline':
    case 'cancel':
      next = respond(state, side, action.type);
      break;
    default:
      throw new Error('无效的象棋操作');
  }
  return { ...next, state: { ...next.state, version: state.version + 1 } };
}

export function forfeit(_state, side) {
  return { winner: opposite(side), reason: 'forfeit' };
}
