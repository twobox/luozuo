import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, legalColumns, play } from '../games/connect-four/rules.js';
import { chooseConnectFourBotAction } from './connect-four-local.js';

const choose = (state,difficulty) => chooseConnectFourBotAction({seat:state.turn,difficulty,view:state,random:()=>.29});
const run = sequence => sequence.reduce((outcome,column) => play(outcome.state,outcome.state.turn,{type:'drop',column,id:outcome.state.id,version:outcome.state.version}),{state:createState(),result:null});
test('each level chooses legal versioned moves and immediate wins; out-of-turn returns null', () => {
  const initial=createState();
  const attack=run([0,1,0,1,0,1]).state;
  for (const difficulty of ['easy','standard','hard']) {
    const action=choose(initial,difficulty);
    assert.ok(legalColumns(initial.board).includes(action.column));
    assert.equal(action.id,initial.id);
    assert.equal(action.version,initial.version);
    const win=choose(attack,difficulty);
    assert.equal(win.column,0);
    assert.equal(play(attack,'red',win).result.winner,'red');
  }
  assert.equal(chooseConnectFourBotAction({seat:'yellow',difficulty:'hard',view:initial}),null);
});
test('standard and hard block immediate opponent victory', () => {
  const state = run([0,1,0,1,2,1]).state;
  for (const difficulty of ['standard','hard']) assert.equal(choose(state,difficulty).column,1);
});
test('bot-vs-bot reaches a rules-defined end within 42 moves', () => {
  let state=createState(),result;
  for(let i=0;i<42&&!result;i++){
    const action=choose(state,state.turn==='red'?'standard':'easy');
    assert.ok(legalColumns(state.board).includes(action.column));
    ({state,result}=play(state,state.turn,action));
  }
  assert.ok(result);
  assert.equal(state.turn,null);
});
