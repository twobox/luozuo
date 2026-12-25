import * as gomoku from '../games/gomoku/rules.js';
import * as go from '../games/go/rules.js';
import * as doudizhu from '../games/doudizhu/rules.js';
import * as xiangqi from '../games/xiangqi/rules.js';
import * as minesweeper from '../games/minesweeper/rules.js';
import * as guessNumber from '../games/guess-number/rules.js';
import * as zhajinhua from '../games/zhajinhua/rules.js';
import * as niuniu from '../games/niuniu/rules.js';
import * as paodekuai from '../games/paodekuai/rules.js';
import * as paodekuaiV2 from '../games/paodekuai-v2/rules.js';
import * as checkers from '../games/checkers/rules.js';
import * as fengxinMahjong from '../games/fengxin-mahjong/rules.js';
import * as texasHoldem from '../games/texas-holdem/rules.js';
import * as reversi from '../games/reversi/rules.js';
import * as connectFour from '../games/connect-four/rules.js';
import * as jungle from '../games/jungle/rules.js';
import * as ludo from '../games/ludo/rules.js';
import * as twentyFour from '../games/twenty-four/rules.js';
import * as drawGuess from '../games/draw-guess/rules.js';
import * as botRules from './bots.js';
import { BOT_GAMES } from '../shared/bots.js';

export const rulesByGame = new Map([
  ['gomoku', gomoku], ['go', go], ['doudizhu', doudizhu], ['xiangqi', xiangqi],
  ['minesweeper', minesweeper], ['guess-number', guessNumber],
  ['zhajinhua', zhajinhua], ['niuniu', niuniu], ['paodekuai', paodekuai],
  ['paodekuai-v2', paodekuaiV2],
  ['reversi', reversi], ['connect-four', connectFour], ['jungle', jungle],
  ['ludo', ludo], ['twenty-four', twentyFour], ['draw-guess', drawGuess],
  ['checkers', checkers], ['fengxin-mahjong', fengxinMahjong], ['texas-holdem', texasHoldem],
]);
export const botByGame = new Map(BOT_GAMES.map(game => [game, botRules]));
