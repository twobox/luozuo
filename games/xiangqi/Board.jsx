import { useRef, useState } from 'react';
import { PieceGlyph } from './PieceGlyph.jsx';
import { files, fileLabel, fileOf, general, glyphs, opposite, ranks, rankOf, sideLabels, sideOf, squares } from './board.js';

const displayOrder = Array.from({ length: squares }, (_, index) => index);
const lines = (count, axis) => Array.from({ length: count }, (_, index) => {
  const broken = axis === 'file' && index > 0 && index < count - 1;
  return <i className={'xiangqi-line ' + axis + (broken ? ' crosses-river' : '')}
    key={index} style={{ '--position': index / (count - 1) * 100 + '%' }} />;
});
const cannonMarks = [19, 25, 64, 70];
const soldierMarks = [27, 29, 31, 33, 35, 54, 56, 58, 60, 62];

function GridLines() {
  return (
    <div className="xiangqi-lines" aria-hidden="true">
      {lines(ranks, 'rank')}
      {lines(files, 'file')}
      <i className="xiangqi-palace top" /><i className="xiangqi-palace bottom" />
      <div className="xiangqi-river"><span>楚河</span><span>漢界</span></div>
    </div>
  );
}

function Coordinates({ side, flipped }) {
  return (
    <div className="xiangqi-coordinates" aria-hidden="true">
      {displayOrder.slice(0, files).map(index => (
        <span key={index}>{fileLabel(flipped ? files - 1 - index : index, side)}</span>
      ))}
    </div>
  );
}

export function Board({ board, flipped, last, selected, targets, enabled, onChoose }) {
  const grid = useRef(null);
  const [focused, setFocused] = useState(76);

  function keyDown(event, cell) {
    if (event.key === 'Escape' && selected !== null) {
      event.stopPropagation();
      onChoose(null);
      return;
    }
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -files, ArrowDown: files }[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    if ((delta === -1 && fileOf(cell) === 0) || (delta === 1 && fileOf(cell) === files - 1)) return;
    grid.current.children[cell + delta]?.focus();
  }

  return (
    <div className="xiangqi-frame">
      <Coordinates side={flipped ? 'red' : 'black'} flipped={flipped} />
      <div className="xiangqi-surface">
        <GridLines />
        <div className="xiangqi-grid" role="group" ref={grid} aria-label="中国象棋棋盘，方向键移动，回车选子或走棋">
          {displayOrder.map(cell => {
            const index = flipped ? squares - 1 - cell : cell;
            const piece = board[index];
            const side = sideOf(piece);
            const target = targets.has(index);
            const isSelected = index === selected;
            const checked = last?.check && piece === general(opposite(sideOf(last.piece)));
            const inLastMove = index === last?.from || index === last?.to;
            const playable = enabled && (target || isSelected || side === enabled);
            const label = '第' + (fileOf(index) + 1) + '列第' + (rankOf(index) + 1) + '行，' +
              (piece ? sideLabels[side] + glyphs[piece] : '空位') +
              (checked ? '，被将军' : '') + (target ? '，可' + (piece ? '吃子' : '走棋') : '');
            return (
              <button type="button" key={cell}
                className={'xiangqi-point' + (inLastMove ? ' recent' : '') + (isSelected ? ' selected' : '') + (checked ? ' checked' : '')}
                tabIndex={cell === focused ? 0 : -1} aria-label={label} aria-disabled={!playable}
                aria-pressed={enabled && side === enabled ? isSelected : undefined} data-square={index}
                onFocus={() => setFocused(cell)} onKeyDown={event => keyDown(event, cell)}
                onClick={() => { if (playable || (enabled && !piece && selected !== null)) onChoose(index); }}>
                {(cannonMarks.includes(index) || soldierMarks.includes(index)) &&
                  <i aria-hidden="true" className={'xiangqi-cross-mark' + (fileOf(cell) === 0 ? ' left' : fileOf(cell) === files - 1 ? ' right' : '')} />}
                {piece && <span aria-hidden="true" className={'xiangqi-piece ' + side}><PieceGlyph glyph={glyphs[piece]} /></span>}
                {target && <i aria-hidden="true" className={piece ? 'xiangqi-target capture' : 'xiangqi-target'} />}
              </button>
            );
          })}
        </div>
      </div>
      <Coordinates side={flipped ? 'black' : 'red'} flipped={flipped} />
    </div>
  );
}
