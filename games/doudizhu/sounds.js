const deal = [
  { type: 'triangle', frequency: 820, endFrequency: 400, duration: 0.04, volume: 0.065 },
  { type: 'triangle', frequency: 960, endFrequency: 470, at: 0.045, duration: 0.045, volume: 0.075 },
  { type: 'triangle', frequency: 1080, endFrequency: 520, at: 0.09, duration: 0.05, volume: 0.085 },
];
const bid = [
  { frequency: 440, duration: 0.075, volume: 0.1 },
  { frequency: 660, at: 0.05, duration: 0.095, volume: 0.09 },
];
const pass = [
  { frequency: 330, endFrequency: 205, duration: 0.08, volume: 0.085 },
];
export const cardNotes = [
  { type: 'triangle', frequency: 690, endFrequency: 190, duration: 0.075, volume: 0.19 },
  { type: 'triangle', frequency: 1400, endFrequency: 650, duration: 0.033, volume: 0.075 },
];
const bomb = [
  { type: 'triangle', frequency: 180, endFrequency: 55, duration: 0.19, volume: 0.23 },
  { type: 'square', frequency: 94, endFrequency: 46, duration: 0.095, volume: 0.045 },
];

export function doudizhuActionNotes(state, before) {
  if (!before || state.deal !== before.deal) return deal;
  if (state.notice === 'accept') return null;
  if (before.phase === 'bid') {
    const points = state.bids[before.turn];
    if (points === undefined) return null;
    return points ? bid : pass;
  }
  if (state.bombs > before.bombs) return bomb;
  const played = state.trick?.seat;
  if (played && state.counts[played] < before.counts[played]) return cardNotes;
  return state.passes > before.passes ? pass : null;
}

const bidVoices = {
  0: { voice: '/voices/doudizhu/bid-0.mp3', text: '不叫' },
  1: { voice: '/voices/doudizhu/bid-1.mp3', text: '叫一分' },
  2: { voice: '/voices/doudizhu/bid-2.mp3', text: '叫两分' },
  3: { voice: '/voices/doudizhu/bid-3.mp3', text: '叫三分' },
};

const comboVoices = {
  straight: { voice: '/voices/doudizhu/straight.mp3', text: '顺子' },
  consecutivePairs: { voice: '/voices/doudizhu/consecutive-pairs.mp3', text: '连对' },
  plane: { voice: '/voices/doudizhu/plane.mp3', text: '飞机' },
  planeSingles: { voice: '/voices/doudizhu/plane.mp3', text: '飞机' },
  planePairs: { voice: '/voices/doudizhu/plane.mp3', text: '飞机' },
  tripleSingle: { voice: '/voices/doudizhu/triple-single.mp3', text: '三带一' },
  triplePair: { voice: '/voices/doudizhu/triple-pair.mp3', text: '三带二' },
  fourSingles: { voice: '/voices/doudizhu/four-singles.mp3', text: '四带二' },
  fourPairs: { voice: '/voices/doudizhu/four-pairs.mp3', text: '四带两对' },
  bomb: { voice: '/voices/doudizhu/bomb.mp3', text: '炸弹' },
  rocket: { voice: '/voices/doudizhu/rocket.mp3', text: '王炸' },
};

export function doudizhuActionSpeech(state, before) {
  if (!before || state.deal !== before.deal) {
    return { sfx: '/voices/sfx/deal.mp3', voice: null };
  }
  if (state.notice === 'accept') return null;
  if (before.phase === 'bid') {
    const points = state.bids[before.turn];
    if (points === undefined) return null;
    return { sfx: points ? '/voices/sfx/chip.mp3' : '/voices/sfx/fold.mp3', ...bidVoices[points] };
  }
  const played = state.trick?.seat;
  if (played && state.counts[played] < before.counts[played]) {
    const combo = state.trick.combo;
    const left = state.counts[played];
    if (combo.kind === 'rocket' || combo.kind === 'bomb') {
      return { sfx: '/voices/sfx/bomb.mp3', ...comboVoices[combo.kind] };
    }
    if (left === 1) {
      return { sfx: '/voices/sfx/reveal.mp3', voice: '/voices/doudizhu/last-1.mp3', text: '我只剩一张牌' };
    }
    if (left === 2) {
      return { sfx: '/voices/sfx/reveal.mp3', voice: '/voices/doudizhu/last-2.mp3', text: '我只剩两张牌' };
    }
    const isFollow = Boolean(before.trick && before.trick.seat !== played);
    if (isFollow) {
      return { sfx: '/voices/sfx/flip.mp3', voice: '/voices/doudizhu/beat.mp3', text: '管上' };
    }
    if (combo.kind === 'single' && combo.high >= 3 && combo.high <= 17) {
      return { sfx: '/voices/sfx/flip.mp3', voice: `/voices/doudizhu/single-${combo.high}.mp3`, text: '出牌' };
    }
    if (combo.kind === 'pair' && combo.high >= 3 && combo.high <= 15) {
      return { sfx: '/voices/sfx/flip.mp3', voice: `/voices/doudizhu/pair-${combo.high}.mp3`, text: '对子' };
    }
    if (combo.kind === 'triple' && combo.high >= 3 && combo.high <= 15) {
      return { sfx: '/voices/sfx/reveal.mp3', voice: `/voices/doudizhu/triple-${combo.high}.mp3`, text: '三张' };
    }
    if (comboVoices[combo.kind]) {
      return { sfx: '/voices/sfx/reveal.mp3', ...comboVoices[combo.kind] };
    }
    return { sfx: '/voices/sfx/flip.mp3', voice: null };
  }
  if (state.passes > before.passes) {
    return { sfx: '/voices/sfx/fold.mp3', voice: '/voices/doudizhu/pass.mp3', text: '不要' };
  }
  return null;
}
