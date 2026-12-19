const deal = [
  { type: 'triangle', frequency: 820, endFrequency: 420, duration: 0.04, volume: 0.07 },
  { type: 'triangle', frequency: 960, endFrequency: 480, at: 0.045, duration: 0.045, volume: 0.08 },
  { type: 'triangle', frequency: 1080, endFrequency: 540, at: 0.09, duration: 0.05, volume: 0.085 },
];

export const chipNotes = [
  { type: 'triangle', frequency: 760, endFrequency: 260, duration: 0.06, volume: 0.16 },
  { type: 'sine', frequency: 1320, endFrequency: 880, at: 0.015, duration: 0.04, volume: 0.07 },
];

const lookNotes = [
  { type: 'triangle', frequency: 580, endFrequency: 840, duration: 0.055, volume: 0.1 },
];

const raiseNotes = [
  { type: 'triangle', frequency: 660, duration: 0.065, volume: 0.12 },
  { type: 'triangle', frequency: 990, at: 0.055, duration: 0.09, volume: 0.11 },
];

const compareNotes = [
  { type: 'triangle', frequency: 520, endFrequency: 240, duration: 0.12, volume: 0.18 },
  { type: 'square', frequency: 310, endFrequency: 180, at: 0.04, duration: 0.1, volume: 0.05 },
];

const foldNotes = [
  { frequency: 340, endFrequency: 195, duration: 0.09, volume: 0.09 },
];

export function zhajinhuaActionNotes(state, before) {
  if (!before || state.id !== before.id) return deal;
  if (state.version === before.version) return null;
  const action = state.lastAction;
  if (!action) return null;
  if (action.type === 'look') return lookNotes;
  if (action.type === 'call') return chipNotes;
  if (action.type === 'raise') return raiseNotes;
  if (action.type === 'compare') return compareNotes;
  if (action.type === 'fold') return foldNotes;
  return null;
}

const handVoices = {
  豹子: '/voices/zhajinhua/leopard.mp3',
  顺金: '/voices/zhajinhua/straight-flush.mp3',
  金花: '/voices/zhajinhua/flush.mp3',
  顺子: '/voices/zhajinhua/straight.mp3',
  对子: '/voices/zhajinhua/pair.mp3',
  散牌: '/voices/zhajinhua/high.mp3',
};

const bigHands = new Set(['豹子', '顺金', '金花']);

export function zhajinhuaActionSpeech(state, before, result) {
  if (!before || state.id !== before.id) {
    return { sfx: '/voices/sfx/deal.mp3', sfxDurationMs: 750, voice: '/voices/common/start-bet.mp3', text: '开始下注' };
  }
  if (state.version === before.version) return null;
  const action = state.lastAction;
  if (!action) return null;
  if (action.type === 'look') {
    return { sfx: '/voices/sfx/flip.mp3', voice: '/voices/zhajinhua/look.mp3', text: '看牌' };
  }
  if (action.type === 'call') {
    if (result?.reason === 'showdown' && handVoices[result.winningHand]) {
      return {
        sfx: bigHands.has(result.winningHand) ? '/voices/sfx/big-hand.mp3' : '/voices/sfx/reveal.mp3',
        voice: handVoices[result.winningHand],
        text: result.winningHand,
      };
    }
    return action.seen
      ? { sfx: '/voices/sfx/chip.mp3', voice: '/voices/zhajinhua/call.mp3', text: '跟注' }
      : { sfx: '/voices/sfx/chip.mp3', voice: '/voices/zhajinhua/blind.mp3', text: '闷牌' };
  }
  if (action.type === 'raise') {
    if (result?.reason === 'showdown' && handVoices[result.winningHand]) {
      return {
        sfx: bigHands.has(result.winningHand) ? '/voices/sfx/big-hand.mp3' : '/voices/sfx/reveal.mp3',
        voice: handVoices[result.winningHand],
        text: result.winningHand,
      };
    }
    return { sfx: '/voices/sfx/chip.mp3', voice: '/voices/zhajinhua/raise.mp3', text: '加注' };
  }
  if (action.type === 'compare') {
    if (result?.reason === 'compare' && handVoices[result.winningHand] && bigHands.has(result.winningHand)) {
      return { sfx: '/voices/sfx/compare.mp3', voice: handVoices[result.winningHand], text: result.winningHand };
    }
    return { sfx: '/voices/sfx/compare.mp3', voice: '/voices/zhajinhua/compare.mp3', text: '比牌' };
  }
  if (action.type === 'fold') {
    return { sfx: '/voices/sfx/fold.mp3', voice: '/voices/zhajinhua/fold.mp3', text: '弃牌' };
  }
  return null;
}
