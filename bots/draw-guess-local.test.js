import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseDrawGuessBotAction, rankVisibleDrawings } from './draw-guess-local.js';
import { words } from '../games/draw-guess/words.js';
import { createState, play, view } from '../games/draw-guess/rules.js';
test('drawing bot submits valid original line art; hard guessing ranks identical public artwork first without word',()=>{
 for(let i=0;i<words.length;i++){
  let state=createState({wordIndex:i});
  const draw=chooseDrawGuessBotAction({seat:state.turn,difficulty:'hard',view:view(state,state.turn)});
  assert.ok(draw.strokes.length);
  state=play(state,state.turn,draw).state;
  const publicView=view(state,state.turn);
  assert.equal(publicView.word,null);
  const guess=chooseDrawGuessBotAction({seat:state.turn,difficulty:'hard',view:publicView});
  assert.equal(guess.value,words[i].word,words[i].word);
  const next=play(state,state.turn,guess).state;
  assert.equal(next.round,2);
 }
});
test('all difficulty moves legal with public info only; repeated guesses filtered',()=>{
 let state=createState({wordIndex:0});
 for(const difficulty of ['easy','standard','hard']){
  const drawn=play(state,state.turn,chooseDrawGuessBotAction({seat:state.turn,difficulty,view:view(state,state.turn),random:()=>0})).state;
  const v=view(drawn,drawn.turn);
  const guess=chooseDrawGuessBotAction({seat:drawn.turn,difficulty,view:v,random:()=>0});
  assert.doesNotThrow(()=>play(drawn,drawn.turn,guess));
  assert.ok(!rankVisibleDrawings(v.strokes,v.category,v.wordLength,[{text:guess.value}]).some(item=>item.word===guess.value));
 }
});
