import { GomokuView } from '../games/gomoku/View.jsx';
import { DoudizhuView } from '../games/doudizhu/View.jsx';
import { XiangqiView } from '../games/xiangqi/View.jsx';

export const gameViews = new Map([['gomoku', GomokuView], ['doudizhu', DoudizhuView], ['xiangqi', XiangqiView]]);
