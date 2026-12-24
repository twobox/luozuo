import { BookOpen, ScrollText } from 'lucide-react';
import { Dialog } from '../../src/components/Common.jsx';
import { glyphs, sideOf } from './board.js';
import { PieceGlyph } from './PieceGlyph.jsx';

const pieceRules = [
  ['帥', '帅与将', '在九宫内横走或竖走一格。双方帅将不能在同一路无子相隔。'],
  ['仕', '仕与士', '在九宫内斜走一格。'],
  ['相', '相与象', '斜走两格，不能过河。中间有子时不能走。'],
  ['傌', '马', '走日字，先走一格直线，再斜走一格。直线方向邻格有棋子时会蹩马腿。'],
  ['俥', '车', '沿横线或竖线走，不能越过棋子。'],
  ['炮', '炮', '平时走法同车。吃子时，中间须恰好隔一个棋子。'],
  ['兵', '兵与卒', '每次前进一步。过河后也可向左或向右一步，始终不能后退。'],
];

export function XiangqiHelp({ onClose }) {
  return (
    <Dialog title="中国象棋玩法" icon={BookOpen} onClose={onClose}>
      <p className="dialog-description">红方先手，双方轮流走棋。选择己方棋子，再点标记的落点。被将军时须先解将，无棋可走即判负。</p>
      <dl className="xiangqi-help">
        {pieceRules.map(([glyph, name, rule]) => (
          <div key={glyph}>
            <dt><span className="xiangqi-help-marker" aria-hidden="true"><PieceGlyph glyph={glyph} /></span>{name}</dt>
            <dd>{rule}</dd>
          </div>
        ))}
      </dl>
      <p className="xiangqi-help-footer">同一局面第三次出现时，单方持续将军判负，其余重复局面判和。连续 60 回合未吃子判和。</p>
      <p className="xiangqi-help-footer">申请悔棋后先暂停走棋。对方同意后，棋局回到你上一次走棋之前。求和须双方同意，继续走棋会撤销求和请求。</p>
    </Dialog>
  );
}

export function MoveRecord({ history, onClose }) {
  const rounds = history.filter((_, index) => index % 2 === 0);
  return (
    <Dialog title="走棋记录" icon={ScrollText} onClose={onClose}>
      {rounds.length ? <table className="xiangqi-record">
        <thead><tr><th scope="col">回合</th><th scope="col">红方</th><th scope="col">黑方</th></tr></thead>
        <tbody>
          {rounds.map((red, index) => {
            const black = history[index * 2 + 1];
            return <tr key={index}>
              <th scope="row">{index + 1}</th>
              {[red, black].map((move, column) => <td key={column}>
                {move ? <><strong className={sideOf(move.piece)}>{move.label}</strong>
                  {(move.check || move.captured) && <small>
                    {move.captured && ('吃' + glyphs[move.captured])}{move.captured && move.check && ' · '}{move.check && '将军'}
                  </small>}</> : '—'}
              </td>)}
            </tr>;
          })}
        </tbody>
      </table> : <p className="dialog-description">开局走棋后，记录会显示在这里。</p>}
    </Dialog>
  );
}
