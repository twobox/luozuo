import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseGoBotAction } from './go-local.js';
import { createState, play, view } from '../games/go/rules.js';

for(const difficulty of ['easy','standard','hard']) test('围棋机器人合法落子：'+difficulty,()=>{
  let state=createState();
  for(let i=0;i<20;i++){
    const action=chooseGoBotAction({seat:state.turn,difficulty,view:view(state),random:()=>0});
    assert.equal(action.type,'move');
    state=play(state,state.turn,action).state;
    assert.equal(state.version,i+1);
  }
});
test('围棋机器人提子、遵守禁入点及没有合法点时停着',()=>{
  const state=createState();
  state.board[0]='white';state.board[1]='black';
  const action=chooseGoBotAction({seat:'black',difficulty:'hard',view:view(state),random:()=>0});
  assert.equal(action.index,19);
  assert.equal(play(state,'black',action).state.board[0],null);
  state.ko=19;
  assert.notEqual(chooseGoBotAction({seat:'black',difficulty:'hard',view:view(state)}).index,19);
  state.board.fill('black');state.board[180]=null;
  assert.equal(chooseGoBotAction({seat:'black',difficulty:'hard',view:view(state)}).type,'pass');
});
