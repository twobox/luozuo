import { GoView } from '../games/go/View.jsx';
import { GomokuView } from '../games/gomoku/View.jsx';
import { DoudizhuView } from '../games/doudizhu/View.jsx';
import { XiangqiView } from '../games/xiangqi/View.jsx';
import { MinesweeperView } from '../games/minesweeper/View.jsx';
import { GuessNumberView } from '../games/guess-number/View.jsx';
import { CheckersView } from '../games/checkers/View.jsx';

export const gameViews = new Map([
  ['gomoku', GomokuView], ['go', GoView], ['doudizhu', DoudizhuView], ['xiangqi', XiangqiView],
  ['minesweeper', MinesweeperView], ['guess-number', GuessNumberView],
  ['checkers', CheckersView],
]);
