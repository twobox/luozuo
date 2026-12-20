import assert from 'node:assert/strict';
import { test } from 'node:test';
import { botAction, chooseMove } from './gomoku-local.js';
import { normalizeBotDifficulty } from '../shared/bots.js';
import { createState, play } from '../games/gomoku/rules.js';

function stateWith(board, turn = 'white') {
  const state = createState();
  state.board = board;
  state.turn = turn;
  state.moves = board.filter(Boolean).length;
  return state;
}

test('机器人优先赢棋，再防住对手的下一步胜着', () => {
  const winning = Array(225).fill(null);
  for (const index of [112, 113, 114, 115]) winning[index] = 'white';
  assert.equal([112, 113, 114, 115].includes(chooseMove(stateWith(winning), 'white', 'standard')), false);
  assert.equal(chooseMove(stateWith(winning), 'white', 'hard') === 116 ||
    chooseMove(stateWith(winning), 'white', 'hard') === 111, true);

  const blocking = Array(225).fill(null);
  for (const index of [112, 113, 114, 115]) blocking[index] = 'black';
  const move = chooseMove(stateWith(blocking), 'white', 'standard');
  assert.ok([111, 116].includes(move));
});

test('机器人返回的动作经过五子棋规则校验，难度输入有安全默认值', () => {
  const state = createState();
  const index = chooseMove(state, 'black', 'unknown');
  const result = play(state, 'black', botAction({ ...state, history: undefined }, 'black', 'unknown'));
  assert.equal(result.state.moves, 1);
  assert.equal(normalizeBotDifficulty('unknown'), 'standard');
  assert.equal(normalizeBotDifficulty('hard'), 'hard');
});
