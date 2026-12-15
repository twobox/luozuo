export const files = 9;
export const ranks = 10;
export const squares = files * ranks;
export const fileOf = index => index % files;
export const rankOf = index => Math.floor(index / files);
const square = (file, rank) => rank * files + file;

export const opposite = side => side === 'red' ? 'black' : 'red';
export const sideOf = piece => piece ? (piece[0] === 'r' ? 'red' : 'black') : null;
export const general = side => side === 'red' ? 'rK' : 'bK';

export const glyphs = {
  rK: '帥', rA: '仕', rB: '相', rN: '傌', rR: '俥', rC: '炮', rP: '兵',
  bK: '將', bA: '士', bB: '象', bN: '馬', bR: '車', bC: '砲', bP: '卒',
};

export const sideLabels = { red: '红方', black: '黑方' };
export const fileLabel = (file, side) => side === 'red' ? '九八七六五四三二一'[file] : file + 1;

export function openingBoard() {
  const board = Array(squares).fill(null);
  for (const [prefix, home, cannon, soldier] of [['b', 0, 2, 3], ['r', 9, 7, 6]]) {
    [...'RNBAKABNR'].forEach((kind, file) => { board[square(file, home)] = prefix + kind; });
    for (const file of [1, 7]) board[square(file, cannon)] = prefix + 'C';
    for (const file of [0, 2, 4, 6, 8]) board[square(file, soldier)] = prefix + 'P';
  }
  return board;
}

export function isSquare(index) {
  return Number.isInteger(index) && index >= 0 && index < squares;
}

function acrossRiver(rank, side) {
  return side === 'red' ? rank < 5 : rank >= 5;
}

function inPalace(file, rank, side) {
  return file >= 3 && file <= 5 && (side === 'red' ? rank >= 7 : rank <= 2);
}

function intervening(board, from, x, y, dx, dy) {
  const step = Math.sign(dx) + Math.sign(dy) * files;
  const to = square(x + dx, y + dy);
  let count = 0;
  for (let index = from + step; index !== to; index += step) {
    if (board[index]) count++;
  }
  return count;
}

function reaches(board, from, to) {
  if (from === to) return false;
  const piece = board[from];
  const side = sideOf(piece);
  const x = fileOf(from);
  const y = rankOf(from);
  const targetX = fileOf(to);
  const targetY = rankOf(to);
  const dx = targetX - x;
  const dy = targetY - y;
  const width = Math.abs(dx);
  const height = Math.abs(dy);

  switch (piece[1]) {
    case 'K':
      return (width + height === 1 && inPalace(targetX, targetY, side))
        || (dx === 0 && board[to] === general(opposite(side)) && intervening(board, from, x, y, dx, dy) === 0);
    case 'A':
      return width === 1 && height === 1 && inPalace(targetX, targetY, side);
    case 'B':
      return width === 2 && height === 2 && !acrossRiver(targetY, side)
        && !board[square(x + dx / 2, y + dy / 2)];
    case 'N':
      if (width === 2 && height === 1) return !board[square(x + dx / 2, y)];
      if (width === 1 && height === 2) return !board[square(x, y + dy / 2)];
      return false;
    case 'R':
      return (dx === 0 || dy === 0) && intervening(board, from, x, y, dx, dy) === 0;
    case 'C':
      return (dx === 0 || dy === 0) && intervening(board, from, x, y, dx, dy) === (board[to] ? 1 : 0);
    case 'P':
      return (dx === 0 && dy === (side === 'red' ? -1 : 1))
        || (dy === 0 && width === 1 && acrossRiver(y, side));
    default:
      return false;
  }
}

export function inCheck(board, side) {
  const target = board.indexOf(general(side));
  return target === -1 || board.some((piece, from) => sideOf(piece) === opposite(side) && reaches(board, from, target));
}

export function movedBoard(board, from, to) {
  const next = board.slice();
  next[to] = next[from];
  next[from] = null;
  return next;
}

export function legalMove(board, side, from, to) {
  return isSquare(from) && isSquare(to) && sideOf(board[from]) === side
    && sideOf(board[to]) !== side && board[to] !== general(opposite(side))
    && reaches(board, from, to) && !inCheck(movedBoard(board, from, to), side);
}

export function legalTargets(board, side, from) {
  const targets = new Set();
  for (let to = 0; to < squares; to++) {
    if (legalMove(board, side, from, to)) targets.add(to);
  }
  return targets;
}

export function hasLegalMove(board, side) {
  return board.some((piece, from) => sideOf(piece) === side
    && board.some((_, to) => legalMove(board, side, from, to)));
}
