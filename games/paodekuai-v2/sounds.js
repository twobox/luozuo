export const cardNotes = [
  { type: 'triangle', frequency: 690, endFrequency: 190, duration: 0.075, volume: 0.19 },
  { type: 'triangle', frequency: 1400, endFrequency: 650, duration: 0.033, volume: 0.075 },
];

const dealNotes = [
  { type: 'triangle', frequency: 820, endFrequency: 400, duration: 0.04, volume: 0.065 },
  { type: 'triangle', frequency: 960, endFrequency: 470, at: 0.045, duration: 0.045, volume: 0.075 },
  { type: 'triangle', frequency: 1080, endFrequency: 520, at: 0.09, duration: 0.05, volume: 0.085 },
];

const passNotes = [
  { frequency: 330, endFrequency: 205, duration: 0.08, volume: 0.085 },
];

const bombNotes = [
  { type: 'triangle', frequency: 180, endFrequency: 55, duration: 0.19, volume: 0.23 },
  { type: 'square', frequency: 94, endFrequency: 46, duration: 0.095, volume: 0.045 },
];

export function paodekuaiV2ActionNotes(state, before) {
  if (!before || state.id !== before.id) return dealNotes;
  if (state.version === before.version) return null;
  if (state.lastAction?.type === 'pass') return passNotes;
  if (state.lastAction?.type === 'play') {
    return state.lastAction.combo?.kind === 'bomb' ? bombNotes : cardNotes;
  }
  return null;
}

export function paodekuaiV2ActionSpeech(state, before) {
  if (!before || state.id !== before.id) {
    return { sfx: state.phase === 'draw' ? '/voices/sfx/shuffle.mp3' : '/voices/sfx/deal.mp3', sfxDurationMs: state.phase === 'draw' ? 0 : 1250, voice: null };
  }
  if (state.version === before.version) return null;
  const action = state.lastAction;
  if (!action) return null;

  if (action.type === 'draw') {
    return { sfx: '/voices/sfx/flip.mp3', voice: null };
  }
  if (action.type === 'banker') {
    return { sfx: '/voices/sfx/deal.mp3', sfxDurationMs: 1250, voice: null };
  }

  if (action.type === 'pass') {
    return { sfx: '/voices/sfx/fold.mp3', voice: '/voices/doudizhu/pass.mp3', text: '不要' };
  }

  if (action.type === 'play' && action.combo) {
    const combo = action.combo;
    if (combo.kind === 'bomb') {
      return { sfx: '/voices/sfx/bomb.mp3', voice: '/voices/doudizhu/bomb.mp3', text: '炸弹' };
    }
    if (combo.kind === 'single' && combo.high >= 3 && combo.high <= 15) {
      return { sfx: '/voices/sfx/flip.mp3', voice: `/voices/doudizhu/single-${combo.high}.mp3`, text: combo.label };
    }
    if (combo.kind === 'pair' && combo.high >= 3 && combo.high <= 15) {
      return { sfx: '/voices/sfx/flip.mp3', voice: `/voices/doudizhu/pair-${combo.high}.mp3`, text: combo.label };
    }
    if (combo.kind === 'straight') {
      return { sfx: '/voices/sfx/reveal.mp3', voice: '/voices/doudizhu/straight.mp3', text: '顺子' };
    }
    if (combo.kind === 'consecutivePairs') {
      return { sfx: '/voices/sfx/reveal.mp3', voice: '/voices/doudizhu/consecutive-pairs.mp3', text: '连对' };
    }
    return { sfx: '/voices/sfx/flip.mp3', voice: null };
  }

  return null;
}
