import { GoView } from '../games/go/View.jsx';
import { GomokuView } from '../games/gomoku/View.jsx';
import { DoudizhuView } from '../games/doudizhu/View.jsx';
import { XiangqiView } from '../games/xiangqi/View.jsx';
import { MinesweeperView } from '../games/minesweeper/View.jsx';
import { GuessNumberView } from '../games/guess-number/View.jsx';
import { ZhajinhuaView } from '../games/zhajinhua/View.jsx';
import { NiuniuView } from '../games/niuniu/View.jsx';
import { PaodekuaiView } from '../games/paodekuai/View.jsx';
import { CheckersView } from '../games/checkers/View.jsx';
import { FengxinMahjongView } from '../games/fengxin-mahjong/View.jsx';
import { TexasHoldemView } from '../games/texas-holdem/View.jsx';
import { VoiceRoomView } from './components/VoiceRoomView.jsx';

export const gameViews = new Map([
  ['gomoku', GomokuView], ['go', GoView], ['doudizhu', DoudizhuView], ['xiangqi', XiangqiView],
  ['minesweeper', MinesweeperView], ['guess-number', GuessNumberView],
  ['zhajinhua', ZhajinhuaView], ['niuniu', NiuniuView], ['paodekuai', PaodekuaiView],
  ['checkers', CheckersView], ['fengxin-mahjong', FengxinMahjongView], ['texas-holdem', TexasHoldemView],
  ['voice-room', VoiceRoomView],
]);
