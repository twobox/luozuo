import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseXiangqiBotAction } from './xiangqi-local.js';
import { createState, play, view } from '../games/xiangqi/rules.js';
import { legalMove } from '../games/xiangqi/board.js';

for (const difficulty of ['easy','standard','hard']) test('象棋机器人合法连续走棋：'+difficulty, () => {
  let state=createState();
  for(let i=0;i<8;i++){
    const action=chooseXiangqiBotAction({seat:state.turn,difficulty,view:view(state),random:()=>0});
    assert.ok(legalMove(state.board,state.turn,action.from,action.to));
    const next=play(state,state.turn,action);
    assert.equal(next.state.version,state.version+1);
    state=next.state;
    if(next.result)break;
  }
});
test('象棋机器人处理非本回合悔棋、求和与版本',()=>{
  let state=createState();
  state=play(state,'red',{id:state.id,version:0,type:'move',from:54,to:45}).state;
  state=play(state,'red',{id:state.id,version:1,type:'undo'}).state;
  const action=chooseXiangqiBotAction({seat:'black',difficulty:'hard',view:view(state)});
  assert.equal(action.type,'accept');
  state=play(state,'black',action).state;
  assert.equal(state.history.length,0);
  assert.equal(state.turn,'red');
  assert.equal(chooseXiangqiBotAction({seat:'black',view:view(state)}),null);
  state=play(state,'red',{id:state.id,version:state.version,type:'draw'}).state;
  assert.equal(play(state,'black',chooseXiangqiBotAction({seat:'black',view:view(state)})).result.reason,'agreement');
});
