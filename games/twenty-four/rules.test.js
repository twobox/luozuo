import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeats, normalizeSettings, createState, evaluateExpression, solve24, makePuzzle, play, onTimeout, forfeit, view } from './rules.js';
const action=(state,type,expression)=>({id:state.id,version:state.version,type,expression});
test('exact fraction arithmetic, duplicates, parser rejects injection and invalid use',()=>{
  assert.equal(evaluateExpression('6/(1-3/4)',[6,1,3,4]).correct,true);
  assert.equal(evaluateExpression('(3+3)*(2+2)',[3,3,2,2]).correct,true);
  assert.equal(evaluateExpression('(13+1)*(3+1)',[13,1,3,1]).correct,false);
  for(const value of ['globalThis.alert(1)','6/0','63+4+1','6/(1-1/4)','6(1+3)+4','6/(1-3/4))']) assert.throws(()=>evaluateExpression(value,[6,1,3,4]));
  assert.throws(()=>evaluateExpression('6/(1-1)*4',[6,1,1,4]),/除数/);
});
test('generated puzzles always solvable; solver handles repeated and fractional values',()=>{
  for(const cards of [[3,3,8,8],[1,3,4,6],...Array.from({length:20},()=>makePuzzle())]) assert.equal(evaluateExpression(solve24(cards),cards).correct,true);
  assert.equal(solve24([1,1,1,1]),null);
});
test('settings, turn/version checks, scoring, pass and timeouts',()=>{
  assert.equal(normalizeSettings({players:40}).players,8);
  assert.equal(normalizeSettings({players:'invalid'}).players,2);
  assert.equal(createSeats(8).length,8);
  let state=createState({seatIds:['a','b','c'],cards:[1,3,4,6],totalRounds:2});
  assert.throws(()=>play(state,'b',action(state,'pass')));
  assert.throws(()=>play(state,'a',{...action(state,'pass'),version:-1}));
  const first=play(state,'a',action(state,'solve','6/(1-3/4)'));
  assert.equal(first.state.round,2);
  assert.equal(first.state.scores.a,1);
  assert.equal(first.state.turn,'b');
  state=onTimeout(first.state).state;
  assert.equal(state.turn,'c');
  state=play(state,'c',action(state,'pass')).state;
  const last=play(state,'a',action(state,'pass'));
  assert.equal(last.result.winner,'a');
  assert.equal(last.state.done,true);
  assert.equal(last.state.history.length,2);
  assert.equal(view(last.state),last.state);
  assert.equal(forfeit(state,'a').winner,null);
});

test('all supported room sizes offer every player an equal number of first-answer opportunities',()=>{
  for(let count=2;count<=8;count++){
    const seatIds=createSeats(count).map(seat=>seat.id);
    let state=createState({seatIds});
    assert.ok(state.totalRounds>=5&&state.totalRounds<=8);
    assert.equal(state.totalRounds%count,0);
    const firstTurns=Object.fromEntries(seatIds.map(id=>[id,0]));
    while(!state.done){
      firstTurns[state.turn]++;
      state=play(state,state.turn,action(state,'solve',solve24(state.cards))).state;
    }
    assert.equal(new Set(Object.values(firstTurns)).size,1);
    assert.ok(Object.values(firstTurns).every(n=>n>=1));
  }
});
