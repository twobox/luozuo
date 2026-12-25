import {finishLine,planePosition} from './rules.js';

// The authoritative move includes the pre-bonus landing and each hop/flight
// destination. Generate visual waypoints without changing the game state.
export function movementPath(last){
 if(!last||last.type!=='move')return [];
 const {seat,index,from,dice,landings,to}=last;
 const progress=[from];
 if(from===-1)progress.push(0);
 else{
  for(let step=1;step<=dice;step++){
   const p=from+step;
   progress.push(p>finishLine?2*finishLine-p:p);
  }
  for(const p of landings??[to])if(progress.at(-1)!==p)progress.push(p);
 }
 return progress.map(p=>planePosition(seat,p,index)).filter(Boolean);
}
export const diceDuration=280;
export function movementDuration(last){
 const steps=movementPath(last).length-1;
 return Math.min(540,Math.max(360,steps*65+(last?.bonus==='flight'||last?.bonus==='hop-flight'?95:0)));
}
