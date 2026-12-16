import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createState, play, rematchPlayers, size, view } from './rules.js';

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

const act = (state, seat, type, fields) => play(state, seat, { id: state.id, version: state.version, type, ...fields }).state;

test('五子棋悔棋需要对手同意，撤回自己的上一手和已经落下的应手', () => {
  const initial = createState();
  assert.throws(() => act(initial, 'black', 'undo'), /没有可悔/);
  const black = act(initial, 'black', 'move', { index: 112 });
  assert.throws(() => act(black, 'white', 'undo'), /没有可悔/);
  const beforeReply = act(black, 'black', 'undo');
  assert.throws(() => act(beforeReply, 'white', 'move', { index: 111 }), /先处理/);
  assert.throws(() => act(beforeReply, 'black', 'accept'), /没有可处理/);
  assert.deepEqual(act(beforeReply, 'white', 'accept').board, initial.board);

  const white = act(black, 'white', 'move', { index: 111 });
  const reply = act(white, 'black', 'move', { index: 113 });
  const offered = act(reply, 'white', 'undo');
  const restored = act(offered, 'black', 'accept');
  assert.throws(() => act(restored, 'white', 'move', { index: 111, version: reply.version }), /已更新/);
  assert.deepEqual(restored.board, black.board);
  assert.equal(restored.last, 112);
  assert.equal(restored.moves, 1);
  assert.equal(restored.turn, 'white');
  assert.equal(restored.notice, 'accept');
  assert.equal(view(restored).history, undefined);
});

test('拒绝或撤回悔棋时保留棋盘、手数和行棋方', () => {
  const placed = act(createState(), 'black', 'move', { index: 112 });
  const offered = act(placed, 'black', 'undo');
  assert.throws(() => act(offered, 'white', 'cancel'), /没有可处理/);
  for (const [seat, type] of [['black', 'cancel'], ['white', 'decline']]) {
    const state = act(offered, seat, type);
    assert.deepEqual(state, { ...placed, version: offered.version + 1, notice: type });
  }
});
