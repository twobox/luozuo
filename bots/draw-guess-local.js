import { normalizeBotDifficulty } from '../shared/bots.js';
import { words, drawingFor } from '../games/draw-guess/words.js';

// Rasterize each polyline onto a tiny, translation-invariant grid, then compare
// shape occupancy with original picture templates. Only public artwork, category,
// word length and previous *public* guesses are inputs; no hidden answer for guesses.
function fingerprint(strokes){
  const points=strokes.flatMap(s=>s.points);
  if(!points.length)return new Set();
  const minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0]));
  const minY=Math.min(...points.map(p=>p[1])),maxY=Math.max(...points.map(p=>p[1]));
  const scale=23/Math.max(1,maxX-minX,maxY-minY);
  const offsetX=(23-(maxX-minX)*scale)/2,offsetY=(23-(maxY-minY)*scale)/2;
  const cells=new Set();
  const mark=(x,y)=>cells.add(Math.round((x-minX)*scale+offsetX)+25*Math.round((y-minY)*scale+offsetY));
  for(const stroke of strokes){
    mark(...stroke.points[0]);
    for(let i=1;i<stroke.points.length;i++){
      const [x,y]=stroke.points[i-1],[u,v]=stroke.points[i];
      const n=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)*scale*2));
      for(let j=0;j<=n;j++)mark(x+(u-x)*j/n,y+(v-y)*j/n);
    }
  }
  return cells;
}
const templates=new Map(words.map(word=>[word.word,fingerprint(word.strokes)]));
function similarity(a,b){
  let intersection=0;
  for(const cell of a)if(b.has(cell))intersection++;
  // Exact templates score highest; count neighbor hits to tolerate normal human sketches.
  let nearby=0;
  for(const cell of a)if(!b.has(cell)&&[-25,25,-1,1,-26,-24,24,26].some(offset=>b.has(cell+offset)))nearby++;
  return (intersection+.35*nearby)/(a.size+b.size-intersection||1);
}
export function rankVisibleDrawings(strokes,category,wordLength,previous=[]){
  if(!strokes.length)return [];
  const target=fingerprint(strokes),seen=new Set(previous.map(g=>g.text));
  const candidates=words.filter(item=>item.category===category&&[...item.word].length===wordLength&&!seen.has(item.word)&&!item.aliases.some(alias=>seen.has(alias)));
  return candidates.map(item=>({word:item.word,score:similarity(target,templates.get(item.word))})).sort((a,b)=>b.score-a.score);
}
export function chooseDrawGuessBotAction({seat,difficulty,view,random=Math.random}){
  if(!view||view.done||view.turn!==seat)return null;
  const level=normalizeBotDifficulty(difficulty),base={id:view.id,version:view.version};
  if(view.phase==='draw'&&seat===view.drawer){
    if(view.strokes.length)return {...base,type:'finish'};
    const all=drawingFor(view.word);
    if(!all.length)return {...base,type:'pass'};
    // Recreational mode drops some small decorative details while retaining outline.
    const strokes=level==='easy'&&all.length>4?all.slice(0,Math.max(4,all.length-1)):all;
    return {...base,type:'finish',strokes};
  }
  if(view.phase==='guess'&&seat!==view.drawer){
    const ranked=rankVisibleDrawings(view.strokes,view.category,view.wordLength,view.guesses);
    if(!ranked.length)return {...base,type:'pass'};
    const alternate=level==='easy'?random()<.45:level==='standard'?random()<.14:false;
    const index=alternate&&ranked.length>1?Math.min(ranked.length-1,1+Math.floor(random()*2)):0;
    return {...base,type:'guess',value:ranked[index].word};
  }
  return null;
}
