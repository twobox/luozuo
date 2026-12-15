import { describeMatchResult } from '../../src/matchResult.js';

const details = { win: '你连成五子', loss: '对手连成五子', spectator: '已连成五子', draw: '棋盘已下满' };

export function describeResult(match, selfId) {
  return describeMatchResult(match, selfId, (_, outcome) => details[outcome]);
}
