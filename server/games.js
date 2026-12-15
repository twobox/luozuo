import * as gomoku from '../games/gomoku/rules.js';
import * as doudizhu from '../games/doudizhu/rules.js';
import * as xiangqi from '../games/xiangqi/rules.js';

export const rulesByGame = new Map([['gomoku', gomoku], ['doudizhu', doudizhu], ['xiangqi', xiangqi]]);
