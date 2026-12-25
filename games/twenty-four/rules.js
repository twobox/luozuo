import { randomInt } from 'node:crypto';

export const createSeats = (count = 2) => Array.from({ length: count }, (_, i) => ({
  id: 'seat' + (i + 1), label: (i + 1) + '号位', detail: '轮流算数',
}));
export const seats = createSeats();
export function defaultSettings() { return { players: 2 }; }
export function normalizeSettings(input = {}, current = defaultSettings()) {
  const n = Number(input.players);
  return { players: Number.isInteger(n) ? Math.max(2, Math.min(8, n)) : current.players };
}
export function stateOptions(room) { return { seatIds: room.seats.filter(seat => seat.playerId).map(seat => seat.id) }; }

function gcd(a, b) {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}
function fraction(n, d = 1) {
  if (!d) throw new Error('除数不能为零');
  if (d < 0) { n = -n; d = -d; }
  const f = gcd(n, d);
  return [n / f, d / f];
}
function operation(a, b, op) {
  if (op === '+') return fraction(a[0]*b[1]+b[0]*a[1], a[1]*b[1]);
  if (op === '-') return fraction(a[0]*b[1]-b[0]*a[1], a[1]*b[1]);
  if (op === '*') return fraction(a[0]*b[0], a[1]*b[1]);
  if (op === '/') return fraction(a[0]*b[1], a[1]*b[0]);
  throw new Error('不支持的运算符');
}
const validCards = cards => Array.isArray(cards) && cards.length === 4 && cards.every(n => Number.isInteger(n) && n >= 1 && n <= 13);
export function evaluateExpression(expression, cards) {
  if (!validCards(cards) || typeof expression !== 'string' || expression.length > 64) throw new Error('请输入有效算式');
  const clean = expression.replace(/\s/g, '').replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-');
  const tokens = clean.match(/\d+|[()+*/-]/g) ?? [];
  if (!clean || tokens.join('') !== clean || tokens.length > 25) throw new Error('算式仅支持数字、四则运算和括号');
  let cursor = 0;
  const used = [];
  function atom() {
    const token = tokens[cursor++];
    if (token === '(') {
      const value = sum();
      if (tokens[cursor++] !== ')') throw new Error('括号不匹配');
      return value;
    }
    if (!/^(?:[1-9]|1[0-3])$/.test(token ?? '')) throw new Error('请使用牌面数字和运算符');
    const value = Number(token);
    used.push(value);
    if (used.length > 4) throw new Error('四个数字各使用一次');
    return fraction(value);
  }
  function product() {
    let result = atom();
    while (tokens[cursor] === '*' || tokens[cursor] === '/') {
      const op = tokens[cursor++];
      result = operation(result, atom(), op);
    }
    return result;
  }
  function sum() {
    let result = product();
    while (tokens[cursor] === '+' || tokens[cursor] === '-') {
      const op = tokens[cursor++];
      result = operation(result, product(), op);
    }
    return result;
  }
  const value = sum();
  if (cursor !== tokens.length) throw new Error('算式不完整');
  if (used.slice().sort((a,b)=>a-b).join(',') !== cards.slice().sort((a,b)=>a-b).join(',')) throw new Error('必须且只能使用四张牌，各使用一次');
  return { numerator: value[0], denominator: value[1], correct: value[0]===24 && value[1]===1, expression: clean };
}
export function solve24(cards) {
  if (!validCards(cards)) return null;
  function search(items) {
    if (items.length === 1) return items[0].value[0]===24 && items[0].value[1]===1 ? items[0].text : null;
    for (let i=0;i<items.length;i++) for (let j=i+1;j<items.length;j++) {
      const a=items[i], b=items[j], rest=items.filter((_,k)=>k!==i && k!==j);
      for (const [x,y,op] of [[a,b,'+'],[a,b,'*'],[a,b,'-'],[b,a,'-'],[a,b,'/'],[b,a,'/']]) {
        if (op==='/'&&!y.value[0]) continue;
        const solution=search([...rest,{value:operation(x.value,y.value,op),text:'('+x.text+op+y.text+')'}]);
        if (solution) return solution;
      }
    }
    return null;
  }
  return search(cards.map(n=>({value:fraction(n),text:String(n)})));
}
export function makePuzzle() {
  for (let i=0;i<32;i++) {
    const cards=Array.from({length:4},()=>randomInt(1,14));
    if (solve24(cards)) return cards;
  }
  return [1,3,4,6];
}
export function createState({ seatIds=seats.map(s=>s.id), cards=makePuzzle(), totalRounds=seatIds.length*Math.ceil(5/seatIds.length) }={}) {
  if (seatIds.length<2||seatIds.length>8||new Set(seatIds).size!==seatIds.length) throw new Error('玩家人数无效');
  if (!validCards(cards)||!solve24(cards)) throw new Error('本题必须有解');
  return {id:globalThis.crypto.randomUUID(),version:0,players:seatIds,turn:seatIds[0],round:1,totalRounds,cards,
    scores:Object.fromEntries(seatIds.map(seat=>[seat,0])),attempted:[],last:null,history:[],done:false};
}
export function view(state) { return state; }
export function turnLimit() { return 45_000; }
export function botDelay() { return 1200; }
function scoreResult(state,candidates=state.players) {
  const top=Math.max(...candidates.map(seat=>state.scores[seat]));
  const winners=candidates.filter(seat=>state.scores[seat]===top);
  return {winner:winners.length===1?winners[0]:null,reason:winners.length===1?'points':'draw',scores:state.scores};
}
function endRound(state,winner,expression,last) {
  const scores={...state.scores};
  if (winner) scores[winner]++;
  const history=[...state.history,{round:state.round,cards:state.cards,winner,expression:expression??solve24(state.cards)}];
  const next={...state,scores,history,last,attempted:[]};
  if (state.round>=state.totalRounds) {
    const finished={...next,turn:null,done:true};
    return {state:finished,result:scoreResult(finished)};
  }
  return {state:{...next,round:state.round+1,cards:makePuzzle(),turn:state.players[state.round%state.players.length]},result:null};
}
function skipTurn(state,seat,type) {
  const attempted=[...state.attempted,seat], last={seat,type};
  if (attempted.length===state.players.length) return endRound(state,null,null,last);
  let next=state.players[(state.players.indexOf(seat)+1)%state.players.length];
  while(attempted.includes(next)) next=state.players[(state.players.indexOf(next)+1)%state.players.length];
  return {state:{...state,turn:next,attempted,last},result:null};
}
export function play(state,seat,action) {
  if(action?.id!==state.id||action.version!==state.version) throw new Error('对局状态已更新，请重试');
  if(state.done||state.turn!==seat||!state.players.includes(seat)) throw new Error('暂未轮到你');
  let outcome;
  if(action.type==='pass') outcome=skipTurn(state,seat,'pass');
  else if(action.type==='solve') {
    const result=evaluateExpression(action.expression,state.cards);
    outcome=result.correct?endRound(state,seat,result.expression,{seat,type:'correct'}):skipTurn(state,seat,'wrong');
  } else throw new Error('无效操作');
  return {...outcome,state:{...outcome.state,version:state.version+1}};
}
export function onTimeout(state) {
  if(!state.turn||state.done) return {state,result:null};
  const outcome=skipTurn(state,state.turn,'timeout');
  return {...outcome,state:{...outcome.state,version:state.version+1}};
}
export function forfeit(state,seat) {
  return {...scoreResult(state,state.players.filter(player=>player!==seat)),reason:'forfeit'};
}
