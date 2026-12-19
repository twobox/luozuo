const deal = [
  { type: 'triangle', frequency: 800, endFrequency: 420, duration: 0.04, volume: 0.07 },
  { type: 'triangle', frequency: 940, endFrequency: 480, at: 0.045, duration: 0.045, volume: 0.08 },
  { type: 'triangle', frequency: 1080, endFrequency: 540, at: 0.09, duration: 0.05, volume: 0.085 },
];

export const betNotes = [
  { type: 'triangle', frequency: 740, endFrequency: 260, duration: 0.06, volume: 0.16 },
  { type: 'sine', frequency: 1280, endFrequency: 860, at: 0.015, duration: 0.04, volume: 0.07 },
];

const robNotes = [
  { frequency: 480, duration: 0.07, volume: 0.1 },
  { frequency: 720, at: 0.05, duration: 0.09, volume: 0.095 },
];

const passNotes = [
  { frequency: 330, endFrequency: 210, duration: 0.08, volume: 0.085 },
];

const revealNotes = [
  { type: 'triangle', frequency: 680, endFrequency: 240, duration: 0.07, volume: 0.16 },
  { type: 'triangle', frequency: 1180, endFrequency: 620, duration: 0.04, volume: 0.075 },
];

const bigNiuNotes = [
  { frequency: 523, duration: 0.1, volume: 0.11 },
  { frequency: 659, at: 0.065, duration: 0.11, volume: 0.1 },
  { frequency: 784, at: 0.13, duration: 0.16, volume: 0.1 },
];

const bigNiuNames = new Set(['牛牛', '五花牛', '炸弹牛', '五小牛']);

export function niuniuActionNotes(state, before) {
  if (!before || state.id !== before.id) return deal;
  if (state.version === before.version) return null;
  const entry = state.history?.at(-1);
  if (!entry) return null;
  if (entry.type === 'rob') return entry.multiplier === 0 ? passNotes : robNotes;
  if (entry.type === 'banker') return robNotes;
  if (entry.type === 'bet') return betNotes;
  if (entry.type === 'reveal') return bigNiuNames.has(entry.handName) ? bigNiuNotes : revealNotes;
  return null;
}

const niuVoices = {
  无牛: '/voices/niuniu/no-niu.mp3',
  牛一: '/voices/niuniu/niu-1.mp3',
  牛二: '/voices/niuniu/niu-2.mp3',
  牛三: '/voices/niuniu/niu-3.mp3',
  牛四: '/voices/niuniu/niu-4.mp3',
  牛五: '/voices/niuniu/niu-5.mp3',
  牛六: '/voices/niuniu/niu-6.mp3',
  牛七: '/voices/niuniu/niu-7.mp3',
  牛八: '/voices/niuniu/niu-8.mp3',
  牛九: '/voices/niuniu/niu-9.mp3',
  牛牛: '/voices/niuniu/niu-10.mp3',
  五花牛: '/voices/niuniu/five-flower.mp3',
  炸弹牛: '/voices/niuniu/bomb.mp3',
  五小牛: '/voices/niuniu/five-small.mp3',
};

const betVoices = {
  1: '/voices/niuniu/bet-1.mp3',
  2: '/voices/niuniu/bet-2.mp3',
  3: '/voices/niuniu/bet-3.mp3',
  5: '/voices/niuniu/bet-5.mp3',
};

export function niuniuActionSpeech(state, before, result) {
  if (!before || state.id !== before.id) {
    return { sfx: '/voices/sfx/deal.mp3', sfxDurationMs: 950, voice: '/voices/common/start-bet.mp3', text: '开始下注' };
  }
  if (state.version === before.version) return null;
  if (result?.pairResults?.length >= 2) {
    if (result.pairResults.every(item => !item.won)) {
      return { sfx: '/voices/sfx/big-hand.mp3', voice: '/voices/niuniu/banker-sweep.mp3', text: '庄家通杀' };
    }
    if (result.pairResults.every(item => item.won)) {
      return { sfx: '/voices/sfx/big-hand.mp3', voice: '/voices/niuniu/banker-lose-all.mp3', text: '庄家通赔' };
    }
  }
  const entry = state.history?.at(-1);
  if (!entry) return null;
  if (entry.type === 'rob') {
    return entry.multiplier === 0
      ? { sfx: '/voices/sfx/fold.mp3', voice: '/voices/niuniu/rob-0.mp3', text: '不抢庄' }
      : { sfx: '/voices/sfx/chip.mp3', voice: '/voices/niuniu/rob-yes.mp3', text: '抢庄' };
  }
  if (entry.type === 'banker') {
    return { sfx: '/voices/sfx/reveal.mp3', voice: '/voices/niuniu/banker.mp3', text: '坐庄' };
  }
  if (entry.type === 'bet') {
    return {
      sfx: '/voices/sfx/chip.mp3',
      voice: betVoices[entry.multiplier] ?? '/voices/niuniu/bet-1.mp3',
      text: `押${entry.multiplier}倍`,
    };
  }
  if (entry.type === 'reveal') {
    const isBig = bigNiuNames.has(entry.handName);
    return {
      sfx: isBig ? '/voices/sfx/big-hand.mp3' : '/voices/sfx/reveal.mp3',
      voice: niuVoices[entry.handName],
      text: entry.handName ?? '亮牌',
    };
  }
  return null;
}
