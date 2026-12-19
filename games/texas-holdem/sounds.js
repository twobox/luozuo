const chipClick = [
  { type: 'triangle', frequency: 880, endFrequency: 360, duration: 0.055, volume: 0.14 },
];

export function holdemActionNotes(state, before) {
  if (!state?.lastAction) return null;
  if (before?.lastAction?.seq === state.lastAction.seq) return null;
  return chipClick;
}

export function holdemActionSpeech(state, before) {
  if (!state?.lastAction) return null;
  if (before?.lastAction?.seq === state.lastAction.seq) return null;
  const act = state.lastAction;
  switch (act.type) {
    case 'deal':
      return { sfx: '/voices/sfx/deal.mp3', sfxDurationMs: 550, voice: null };
    case 'street':
      return { sfx: '/voices/sfx/flip.mp3', voice: null };
    case 'check':
      return { sfx: '/voices/sfx/reveal.mp3', voice: null };
    case 'call':
      return { sfx: '/voices/sfx/chip.mp3', voice: '/voices/zhajinhua/call.mp3', text: '跟注' };
    case 'bet':
    case 'raise':
      return { sfx: '/voices/sfx/chip.mp3', voice: '/voices/zhajinhua/raise.mp3', text: '加注' };
    case 'allin':
      return { sfx: '/voices/sfx/big-hand.mp3', voice: '/voices/zhajinhua/raise.mp3', text: '全下' };
    case 'fold':
      return { sfx: '/voices/sfx/fold.mp3', voice: '/voices/zhajinhua/fold.mp3', text: '弃牌' };
    case 'showdown':
    case 'win':
      return { sfx: '/voices/sfx/reveal.mp3', voice: null };
    default:
      return null;
  }
}
