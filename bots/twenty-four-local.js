import { normalizeBotDifficulty } from '../shared/bots.js';
import { solve24 } from '../games/twenty-four/rules.js';
export function chooseTwentyFourBotAction({seat,difficulty,view,random=Math.random}) {
  if(!view||view.done||view.turn!==seat) return null;
  const level=normalizeBotDifficulty(difficulty), action={id:view.id,version:view.version};
  if(random()<(level==='easy'?.40:level==='standard'?.12:0)) return {...action,type:'pass'};
  const expression=solve24(view.cards);
  return expression?{...action,type:'solve',expression}:{...action,type:'pass'};
}
