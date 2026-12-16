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
