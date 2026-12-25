import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, legalMoves, play } from '../games/reversi/rules.js';
import { chooseReversiBotAction } from './reversi-local.js';

test('all difficulty levels choose a legal versioned move, and cannot play out of turn', () => {
  const state = createState();
  for (const difficulty of ['easy','standard','hard']) {
    const action = chooseReversiBotAction({seat:state.turn,difficulty,view:state,random:()=>.29});
    assert.ok(legalMoves(state.board,state.turn).includes(action.index));
    assert.equal(action.id,state.id);
    assert.equal(action.version,state.version);
    assert.ok(play(state,state.turn,action).state.board[action.index]);
  }
  assert.equal(chooseReversiBotAction({seat:'white',difficulty:'hard',view:state}),null);
});
test('bot-vs-bot plays a bounded complete game through the actual rule engine', () => {
  let state = createState(), result;
  for (let step=0; step<60 && !result; step++) {
    const action = chooseReversiBotAction({seat:state.turn,difficulty:state.turn==='black'?'standard':'easy',view:state,random:()=>.31});
    assert.ok(action && legalMoves(state.board,state.turn).includes(action.index));
    ({state,result}=play(state,state.turn,action));
  }
  assert.ok(result);
  assert.equal(state.turn,null);
  assert.ok(state.moves <=60);
});
