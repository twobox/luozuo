import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseTwentyFourBotAction } from './twenty-four-local.js';
import { createState, play } from '../games/twenty-four/rules.js';
test('all difficulty actions are legal and hard solves fractional puzzle',()=>{
  const state=createState({cards:[1,3,4,6]});
  for(const difficulty of ['easy','standard','hard']) for(const chance of [0,.9]){
    const action=chooseTwentyFourBotAction({seat:state.turn,difficulty,view:state,random:()=>chance});
    const outcome=play(state,state.turn,action);
    if(difficulty==='hard') assert.equal(outcome.state.scores[state.turn],1);
  }
  assert.equal(chooseTwentyFourBotAction({seat:'not-playing',view:state}),null);
});
