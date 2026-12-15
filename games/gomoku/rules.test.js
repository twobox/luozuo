import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, play, rematchPlayers, size } from './rules.js';

test('同一对玩家再战时交换棋色，换了玩家则按当前座位开局', () => {
  assert.deepEqual(rematchPlayers(undefined, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(rematchPlayers(['a', 'b'], ['a', 'b']), ['b', 'a']);
  assert.deepEqual(rematchPlayers(['a', 'b'], ['b', 'a']), ['b', 'a']);
  assert.deepEqual(rematchPlayers(['b', 'a'], ['b', 'a']), ['a', 'b']);
  assert.deepEqual(rematchPlayers(['a', 'b'], ['a', 'c']), ['a', 'c']);
});

test('服务器拒绝抢回合、越界和占用落点', () => {
  const initial = createState();
  assert.throws(() => play(initial, 'white', { index: 0 }), /还没轮到/);
  for (const index of [-1, size * size, 0.5, '0']) {
    assert.throws(() => play(initial, 'black', { index }), /棋盘上/);
  }
  const { state } = play(initial, 'black', { index: 0 });
  assert.equal(initial.board[0], null);
  assert.throws(() => play(state, 'white', { index: 0 }), /已经有棋子/);
});

test('横竖与两条斜线都能获胜，补中间一子可连成六颗', () => {
  const center = 7 * size + 7;
  for (const stride of [1, size, size + 1, size - 1]) {
    const initial = createState();
    for (const distance of [-2, -1, 1, 2, 3]) {
      initial.board[center + distance * stride] = 'black';
    }
    initial.moves = 5;
    const { state, result } = play(initial, 'black', { index: center });
    assert.deepEqual(result, { winner: 'black', reason: 'win' });
    assert.equal(state.line.length, 6);
    assert.equal(state.turn, null);
  }
});

test('落点在棋盘边缘时，下一行的首列不会接到上一行的末列', () => {
  const initial = createState();
  for (const index of [12, 13, 14, 15]) initial.board[index] = 'black';
  initial.moves = 4;
  const { result } = play(initial, 'black', { index: 16 });
  assert.equal(result, null);
});
