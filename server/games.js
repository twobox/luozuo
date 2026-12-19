import * as gomoku from '../games/gomoku/rules.js';
import * as go from '../games/go/rules.js';
import * as doudizhu from '../games/doudizhu/rules.js';
import * as xiangqi from '../games/xiangqi/rules.js';
import * as minesweeper from '../games/minesweeper/rules.js';
import * as guessNumber from '../games/guess-number/rules.js';
import * as zhajinhua from '../games/zhajinhua/rules.js';
import * as niuniu from '../games/niuniu/rules.js';
import * as paodekuai from '../games/paodekuai/rules.js';
import * as checkers from '../games/checkers/rules.js';
import * as fengxinMahjong from '../games/fengxin-mahjong/rules.js';
import * as texasHoldem from '../games/texas-holdem/rules.js';
import * as botRules from './bots.js';

export const rulesByGame = new Map([
  ['gomoku', gomoku], ['go', go], ['doudizhu', doudizhu], ['xiangqi', xiangqi],
  ['minesweeper', minesweeper], ['guess-number', guessNumber],
  ['zhajinhua', zhajinhua], ['niuniu', niuniu], ['paodekuai', paodekuai],
  ['checkers', checkers], ['fengxin-mahjong', fengxinMahjong], ['texas-holdem', texasHoldem],
]);
export const botByGame = new Map([
  ['gomoku', botRules], ['doudizhu', botRules], ['guess-number', botRules], ['minesweeper', botRules],
  ['zhajinhua', botRules], ['niuniu', botRules], ['paodekuai', botRules],
  ['fengxin-mahjong', botRules], ['texas-holdem', botRules],
]);
