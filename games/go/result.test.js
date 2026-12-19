import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeResult } from './result.js';

const players = ['black-player', 'white-player'];
const winner = { winnerId: 'white-player', winnerName: '白方' };

test('认输方、获胜方和观战者看到各自的结果说明', () => {
  const match = {
    players,
    result: {
      ...winner, reason: 'forfeit',
      forfeit: { cause: 'resigned', playerId: 'black-player', playerName: '黑方' },
    },
  };
  assert.deepEqual(describeResult(match, 'black-player'), {
    outcome: 'loss', title: '你输了', detail: '你已认输',
  });
  assert.deepEqual(describeResult(match, 'white-player'), {
    outcome: 'win', title: '你赢了！', detail: '对手认输',
  });
  assert.deepEqual(describeResult(match, 'observer'), {
    outcome: 'spectator', title: '白方 获胜', detail: '黑方 认输',
  });
});

test('区分连成五子、离开房间、掉线超时和和棋', () => {
  const describe = (result, viewer = 'white-player') => describeResult({ players, result }, viewer);
  assert.equal(describe({ ...winner, reason: 'win' }, 'black-player').detail, '对手连成五子');
  assert.equal(describe({ ...winner, reason: 'win' }).detail, '你连成五子');
  assert.equal(describe({ ...winner, reason: 'forfeit', forfeit: { cause: 'left' } }).detail, '对手离开了房间');
  assert.equal(describe({ ...winner, reason: 'forfeit', forfeit: { cause: 'timedOut' } }).detail, '对手断线超时');
  assert.equal(describe({ ...winner, reason: 'forfeit' }).detail, '对局提前结束');
  assert.deepEqual(describe({ reason: 'draw' }), { outcome: 'draw', title: '本局和棋', detail: '棋盘已下满' });
});
