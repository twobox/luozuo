import { normalizeBotDifficulty } from '../shared/bots.js';
import { capturedPlanes, finishLine, legalPlanes, safeTrack, trackIndex } from '../games/ludo/rules.js';
export function chooseLudoBotAction({seat,difficulty,view}){
 if(view.turn!==seat)return null;
 const base={id:view.id,version:view.version};
 if(view.phase==='roll')return {...base,type:'roll'};
 const choices=legalPlanes(view,seat);
 if(!choices.length)return null;
 const level=normalizeBotDifficulty(difficulty);
 if(level==='easy')return {...base,type:'move',index:choices[Math.floor(Math.random()*choices.length)].index};
 const score=move=>{
  let value=move.to-Math.max(-1,move.from);
  if(move.to===finishLine)value+=80;
  if(move.bonus==='launch')value+=level==='hard'?20:12;
  value+=capturedPlanes(view,seat,move.to).length*(level==='hard'?42:24);
  const square=trackIndex(seat,move.to);
  if(square!==null&&safeTrack.has(square))value+=6;
  if(level==='hard'&&square!==null&&!safeTrack.has(square)){
   // Penalize the six nearby cells from which an opponent can reach us.
   for(const opponent of view.players.filter(s=>s!==seat)){
    for(const progress of view.planes[opponent]){
     const other=trackIndex(opponent,progress);
     if(other!==null){const gap=(square-other+52)%52;if(gap>=1&&gap<=6)value-=8-(gap/2);}
    }
   }
  }
  return value;
 };
 const pick=choices.reduce((best,candidate)=>score(candidate)>score(best)?candidate:best);
 return {...base,type:'move',index:pick.index};
}
