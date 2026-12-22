import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretations } from './cards.js';
import { playedCards, presentationSeats, freshTableAction, opponentPosition } from './presentation.js';
const card = (rank, suit = 0) => (rank - 3) * 4 + suit;

test('已确认的癞子顺子按对应点数排序，不修改原牌或牌型', () => {
  const cards = [53, card(12,1), card(11,2)];
  const combo = interpretations(cards).find(c => c.kind === 'straight' && c.low === 10);
  assert.deepEqual(playedCards(cards, combo), [{card:53,asRank:10}, {card:card(11,2)}, {card:card(12,1)}]);
  assert.deepEqual(cards, [53,card(12,1),card(11,2)]);
  const pair = [52,card(9)];
  assert.deepEqual(playedCards(pair, interpretations(pair)[0]), [{card:card(9)},{card:52,asRank:9}]);
  const pairs = [53,52,card(8),card(9)];
  assert.deepEqual(playedCards(pairs, interpretations(pairs).find(c=>c.kind==='consecutivePairs' && c.low===8)), [
    {card:card(8)}, {card:53,asRank:8}, {card:card(9)}, {card:52,asRank:9},
  ]);
});
test('结算使用历史牌局的座位和玩家，而不使用当前房间的新增座位', () => {
  const seats = Array.from({length:6},(_,i)=>({id:'seat'+(i+1),label:(i+1)+'号位',playerId:'new'+i}));
  const room = {seats,members:[{id:'a',name:'A'},{id:'new1',name:'New'}],match:{
    players:['a','b','c'],state:{players:['seat1','seat2','seat3']},result:{winnerId:'b',winnerName:'B'},
  }};
  const rows = presentationSeats(room,{c:{id:'c',name:'C'}});
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(s=>[s.id,s.playerId,s.member?.name]),[['seat1','a','A'],['seat2','b','B'],['seat3','c','C']]);
  room.seats = seats.slice(0,2);
  assert.equal(presentationSeats(room).length,3);
  assert.equal(presentationSeats({...room,match:null}).length,2);
});
test('只对同一牌局连续到达的真实动作做动画，跳过首次加载、重连和旧动作', () => {
  const prev={id:'m',version:1,connected:true};
  const state={id:'m',version:2,lastAction:{type:'play',seat:'seat2'}};
  assert.equal(freshTableAction(prev,state,true),state.lastAction);
  assert.equal(freshTableAction(prev,{...state,lastAction:{type:'pass',seat:'seat1'}},true).type,'pass');
  assert.equal(freshTableAction(prev,{...state,lastAction:{type:'draw',seat:'seat1',index:2}},true).type,'draw');
  assert.equal(freshTableAction(prev,{...state,lastAction:{type:'banker',seat:'seat2'}},true).type,'banker');
  assert.equal(freshTableAction(null,state,true),null);
  assert.equal(freshTableAction(prev,state,false),null);
  assert.equal(freshTableAction({...prev,connected:false},state,true),null);
  assert.equal(freshTableAction(prev,{...state,version:4},true),null);
  assert.equal(freshTableAction(prev,{...state,id:'new'},true),null);
});
test('2–6 人以及六人观战都沿右、上、左的逆时针顺序排座', () => {
  const expected = [
    ['top'],
    ['right-middle','left-middle'],
    ['right-middle','top','left-middle'],
    ['right-bottom','right-top','left-top','left-bottom'],
    ['right-bottom','right-top','top','left-top','left-bottom'],
    ['right-bottom','right-top','top-right','top-left','left-top','left-bottom'],
  ];
  for (let count=1;count<=6;count++) {
    assert.deepEqual(Array.from({length:count},(_,i)=>opponentPosition(count,i)),expected[count-1]);
  }
});
