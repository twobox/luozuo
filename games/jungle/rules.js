export const rows = 9, cols = 7, size = rows * cols;
export const seats = [{ id: 'red', label: '红方', detail: '先手', glyph: '红' }, { id: 'black', label: '蓝方', detail: '后手', glyph: '蓝' }];
export const animalNames = ['', '鼠', '猫', '狗', '狼', '豹', '虎', '狮', '象'];
export const rankOf = piece => piece ? Number(piece.slice(1)) : 0;
export const sideOf = piece => piece ? piece[0] === 'r' ? 'red' : 'black' : null;
export const opposite = side => side === 'red' ? 'black' : 'red';
const index = (r, c) => r * cols + c;
const inBounds = (r,c) => r >= 0 && r < rows && c >= 0 && c < cols;
const isIndex = n => Number.isInteger(n) && n >= 0 && n < size;
export const dens = { red: index(8,3), black: index(0,3) };
const traps = { red: new Set([index(8,2),index(8,4),index(7,3)]), black: new Set([index(0,2),index(0,4),index(1,3)]) };
export const terrain = Array.from({length:size}, (_, n) => {
 if (n === dens.red) return 'den-red';
 if (n === dens.black) return 'den-black';
 if (traps.red.has(n)) return 'trap-red';
 if (traps.black.has(n)) return 'trap-black';
 const r = Math.floor(n/cols), c = n%cols;
 return r>=3 && r<=5 && [1,2,4,5].includes(c) ? 'water' : 'land';
});
const water = n => terrain[n] === 'water';
const dirs = [[0,1],[0,-1],[1,0],[-1,0]];

export function openingBoard() {
 const board = Array(size).fill(null);
 const black = [[0,0,7],[0,6,6],[1,1,3],[1,5,2],[2,0,1],[2,2,5],[2,4,4],[2,6,8]];
 for(const [r,c,rank] of black){
  board[index(r,c)]='b'+rank;
  board[index(rows-1-r,cols-1-c)]='r'+rank;
 }
 return board;
}

function canCapture(board, from, to) {
 const attacker=board[from], victim=board[to];
 if (!victim) return true;
 if (sideOf(attacker)===sideOf(victim)) return false;
 // Only rats can cross water normally. Capture between water and land is prohibited.
 if (water(from)!==water(to) && (rankOf(attacker)===1 || rankOf(victim)===1)) return false;
 const side=sideOf(attacker);
 if(traps[side].has(to))return true; // enemy in your trap is powerless
 // An animal in an opponent's trap has no attacking rank.
 if(traps[opposite(side)].has(from)) return false;
 const a=rankOf(attacker),b=rankOf(victim);
 if(a===1&&b===8)return true;
 if(a===8&&b===1)return false;
 return a>=b;
}

export function legalTargets(board, from) {
 if(!isIndex(from)||!board[from])return [];
 const side=sideOf(board[from]), rank=rankOf(board[from]), rr=Math.floor(from/cols), cc=from%cols;
 const result=[];
 for(const [dr,dc] of dirs){
  let r=rr+dr,c=cc+dc;
  if(!inBounds(r,c))continue;
  let to=index(r,c);
  if(water(to)&&rank!==1){
   if(rank!==6&&rank!==7)continue;
   let blocked=false;
   while(inBounds(r,c)&&water(index(r,c))){
    if(board[index(r,c)]){blocked=true;break;}
    r+=dr;c+=dc;
   }
   if(blocked||!inBounds(r,c))continue;
   to=index(r,c);
  }
  if(to===dens[side]||!canCapture(board,from,to))continue;
  result.push(to);
 }
 return result;
}

export function legalMoves(board, side){
 return board.flatMap((piece,from)=>sideOf(piece)===side?legalTargets(board,from).map(to=>({from,to})):[]);
}
export function movedBoard(board,from,to){
 const next=board.slice();next[to]=next[from];next[from]=null;return next;
}
const position=(board,turn)=>board.map(p=>p??'..').join('')+turn;
export function createState(){
 const board=openingBoard(),turn='red';
 return {id:globalThis.crypto.randomUUID(),version:0,board,turn,history:[],moves:0,quiet:0,positions:[position(board,turn)],last:null};
}
export function view({positions,...state}){return state;}
export function rematchPlayers(previous,current){
 return previous?.every(player=>current.includes(player))?previous.slice().reverse():current;
}
export function play(state,side,action={}){
 if(!seats.some(s=>s.id===side))throw new Error('你没有入座');
 if(action.id!==state.id||action.version!==state.version)throw new Error('棋局已更新，请重试');
 if(state.turn!==side)throw new Error('还没轮到你');
 const {from,to}=action;
 if(action.type!=='move'||!isIndex(from)||!isIndex(to)||sideOf(state.board[from])!==side||!legalTargets(state.board,from).includes(to))throw new Error('请选择合法的棋步');
 const piece=state.board[from],captured=state.board[to],board=movedBoard(state.board,from,to),turn=opposite(side);
 const last={from,to,piece,captured},quiet=captured?0:state.quiet+1;
 const positions=[...state.positions,position(board,turn)];
 const history=[...state.history,last];
 let result=null;
 if(to===dens[turn]) result={winner:side,reason:'den'};
 else if(!legalMoves(board,turn).length)result={winner:side,reason:'no-move'};
 else if(positions.filter(p=>p===positions.at(-1)).length>=3)result={reason:'repetition'};
 else if(quiet>=80)result={reason:'no-capture'};
 return {state:{...state,board,turn:result?null:turn,history,positions,quiet,last,moves:state.moves+1,version:state.version+1},result};
}
export function forfeit(_state,seat){return {winner:opposite(seat),reason:'forfeit'};}
