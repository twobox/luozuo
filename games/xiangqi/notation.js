import { fileLabel, fileOf, glyphs, rankOf, sideOf } from './board.js';

export function notation(board, from, to) {
  const piece = board[from];
  const side = sideOf(piece);
  const fromFile = fileOf(from);
  const fromRank = rankOf(from);
  const toFile = fileOf(to);
  const toRank = rankOf(to);
  const sameFile = board.flatMap((entry, index) => entry === piece && fileOf(index) === fromFile ? [index] : []);
  if (side === 'black') sameFile.reverse();

  const markers = { 2: '前後', 3: '前中後', 4: '前二三後', 5: '前二三四後' };
  const prefix = markers[sameFile.length]?.[sameFile.indexOf(from)];
  const name = prefix ? prefix + glyphs[piece] : glyphs[piece] + fileLabel(fromFile, side);
  if (toRank === fromRank) return name + '平' + fileLabel(toFile, side);
  const forward = side === 'red' ? toRank < fromRank : toRank > fromRank;
  const distance = Math.abs(toRank - fromRank);
  const target = toFile === fromFile ? (side === 'red' ? '一二三四五六七八九'[distance - 1] : distance) : fileLabel(toFile, side);
  return name + (forward ? '進' : '退') + target;
}
