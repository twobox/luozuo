const tileTap = [
  { type: 'triangle', frequency: 740, endFrequency: 240, duration: 0.06, volume: 0.16 },
];

export function mahjongActionNotes(state, before) {
  if (!state?.lastAction) return null;
  if (before?.lastAction?.seq === state.lastAction.seq) return null;
  return tileTap;
}

export function mahjongActionSpeech(state, before) {
  if (!state?.lastAction) return null;
  if (before?.lastAction?.seq === state.lastAction.seq) return null;
  const act = state.lastAction;
  switch (act.type) {
    case 'deal':
      return { sfx: '/voices/mahjong/deal.mp3', voice: null };
    case 'draw':
      return { sfx: '/voices/mahjong/draw.mp3', voice: null };
    case 'discard':
      return { sfx: '/voices/mahjong/discard.mp3', voice: null };
    case 'chi':
      return { sfx: '/voices/mahjong/action-sfx.mp3', voice: '/voices/mahjong/chi.mp3', text: '吃' };
    case 'peng':
      return { sfx: '/voices/mahjong/action-sfx.mp3', voice: '/voices/mahjong/peng.mp3', text: '碰' };
    case 'gang':
      return { sfx: '/voices/mahjong/action-sfx.mp3', voice: '/voices/mahjong/gang.mp3', text: '杠' };
    case 'zimo':
      return { sfx: '/voices/mahjong/hu-sfx.mp3', voice: '/voices/mahjong/zimo.mp3', text: '自摸' };
    case 'hu':
      return { sfx: '/voices/mahjong/hu-sfx.mp3', voice: '/voices/mahjong/hu.mp3', text: '胡' };
    case 'liuju':
      return { sfx: '/voices/mahjong/win-sfx.mp3', voice: null };
    default:
      return null;
  }
}
