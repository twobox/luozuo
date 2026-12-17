const moveNotes = [
  { type: 'triangle', frequency: 500, endFrequency: 180, duration: 0.065, volume: 0.18 },
  { type: 'triangle', frequency: 920, endFrequency: 360, duration: 0.035, volume: 0.065, at: 0.018 },
];

export const checkNotes = [
  { type: 'triangle', frequency: 620, endFrequency: 760, duration: 0.08, volume: 0.12 },
  { type: 'triangle', frequency: 820, endFrequency: 980, duration: 0.1, volume: 0.105, at: 0.075 },
];

export function xiangqiActionNotes(state, before) {
  const moves = state?.moves ?? state?.history?.length ?? 0;
  const previousMoves = before?.moves ?? before?.history?.length ?? 0;
  if (moves <= previousMoves) return null;
  return state?.history?.at(-1)?.check ? checkNotes : moveNotes;
}
