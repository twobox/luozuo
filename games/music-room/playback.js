// Pure policy: never hard-seek a healthy player for a small timing difference.
// Native media buffering is browser-owned; use its actual ranges rather than
// assuming that an HTTP response or preload hint means the bytes are playable.
export function bufferedRanges(audio, duration = Infinity) {
  const ranges = [];
  if (!audio || !duration) return ranges;
  for (let i = 0; i < audio.buffered.length; i++) {
    const start = Math.min(duration, audio.buffered.start(i));
    const end = Math.min(duration, audio.buffered.end(i));
    if (end > start) ranges.push([start, end]);
  }
  return ranges;
}
export function bufferedAhead(ranges, position) {
  return Math.max(0, ...ranges.filter(([start, end]) => start <= position + .05 && end > position).map(([, end]) => end - position));
}
export function driftCorrection({ drift, solo, ready, targetBuffered, largeFor, sinceSeek }) {
  if (!ready) return { rate: 1, seek: false };
  const error = Math.abs(drift);
  const ignore = solo ? 1.25 : .25;
  const large = solo ? 8 : 3;
  if (error < ignore) return { rate: 1, seek: false };
  if (error >= large && largeFor >= 4000 && sinceSeek >= 8000 && targetBuffered) return { rate: 1, seek: true };
  // Keep pitch and use very small rate changes to avoid audible speed changes.
  return { rate: 1 + Math.sign(drift) * Math.min(.04, error * .012), seek: false };
}
export function nextPreloadId(music, position, ahead, saveData = false, preloading = false) {
  if (saveData || !music.current || music.paused || music.mode === 'repeat-one' || !music.queue?.length) return '';
  const remaining = music.current.duration - position;
  // Never compete with the current stream on a slow connection. Preload at
  // most one predictable track, only after the current song has enough data.
  return remaining > 0 && remaining <= 25 && ahead >= Math.min(preloading ? 5 : 15, Math.max(.1, remaining - .1))
    ? music.queue[0].id : '';
}

export function currentLyricIndex(lines, position) {
  let left = 0, right = lines.length;
  while (left < right) {
    const mid = (left + right) >> 1;
    if (lines[mid].start <= position) left = mid + 1;
    else right = mid;
  }
  return left - 1;
}
