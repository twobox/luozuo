import { normalizeBotDifficulty } from '../shared/bots.js';
import { cols, dens, legalMoves, movedBoard, opposite, rankOf, sideOf, terrain } from '../games/jungle/rules.js';

function evaluate(board,seat){
 const enemy=opposite(seat);
 if(sideOf(board[dens[enemy]])===seat)return 10000;
 if(sideOf(board[dens[seat]])===enemy)return -10000;
 let score=0;
 for(let p=0;p<board.length;p++){
  const piece=board[p];
  if(!piece)continue;
  const side=sideOf(piece),sign=side===seat?1:-1,rank=rankOf(piece),goal=dens[opposite(side)];
  const dist=Math.abs(p%cols-goal%cols)+Math.abs(Math.floor(p/cols)-Math.floor(goal/cols));
  score+=sign*(rank*16+16+(10-dist)*2+(rank===1?12:0)-(terrain[p]==='trap-'+opposite(side)?rank*4:0));
 }
 return score;
}
function search(board,turn,seat,depth,alpha,beta){
 if(board[dens.red]||board[dens.black]||depth===0)return evaluate(board,seat);
 const moves=legalMoves(board,turn);
 if(!moves.length)return turn===seat?-10000:10000;
 const maximize=turn===seat;
 let best=maximize?-Infinity:Infinity;
 for(const move of moves){
  const value=search(movedBoard(board,move.from,move.to),opposite(turn),seat,depth-1,alpha,beta);
  if(maximize){best=Math.max(best,value);alpha=Math.max(alpha,best);}
  else{best=Math.min(best,value);beta=Math.min(beta,best);}
  if(alpha>=beta)break;
 }
 return best;
}
export function chooseJungleBotAction({seat,difficulty,view}){
 if(view.turn!==seat)return null;
 const moves=legalMoves(view.board,seat);
 if(!moves.length)return null;
 const level=normalizeBotDifficulty(difficulty),win=moves.find(m=>m.to===dens[opposite(seat)]);
 let move=win;
 if(!move){
  if(level==='easy'&&Math.random()<.4)move=moves[Math.floor(Math.random()*moves.length)];
  else{
   const depth=level==='hard'?2:level==='standard'?1:0;
   let best=-Infinity;
   for(const option of moves){
    const value=search(movedBoard(view.board,option.from,option.to),opposite(seat),seat,depth,-Infinity,Infinity);
    if(value>best){best=value;move=option;}
   }
  }
 }
 return {id:view.id,version:view.version,type:'move',...move};
}
