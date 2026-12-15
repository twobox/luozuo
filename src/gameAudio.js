const preference = 'luozuo.game-sound';
let context;
let output;

function initialPreference() {
  try { return localStorage.getItem(preference) !== 'off'; }
  catch { return true; }
}

let enabled = initialPreference();

export function gameAudioEnabled() {
  return enabled;
}

export function setGameAudioEnabled(value) {
  enabled = value;
  if (output) output.gain.setValueAtTime(value ? 1 : 0, context.currentTime);
  try { localStorage.setItem(preference, value ? 'on' : 'off'); }
  catch { /* The setting still applies in this tab. */ }
}

export async function unlockGameAudio() {
  if (!enabled || context?.state === 'running') return;
  try {
    if (!context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      context = new AudioContext();
      output = context.createGain();
      output.connect(context.destination);
    }
    await context.resume();
  } catch {
    // Gameplay remains available when the browser blocks audio.
  }
}

export function enableGameAudioOnInteraction() {
  window.addEventListener('click', unlockGameAudio);
  window.addEventListener('keydown', unlockGameAudio);
  return () => {
    window.removeEventListener('click', unlockGameAudio);
    window.removeEventListener('keydown', unlockGameAudio);
  };
}

export function playGameNotes(notes, delay = 0) {
  if (!enabled || context?.state !== 'running') return;
  const start = context.currentTime + delay;
  for (const { frequency, endFrequency = frequency, at = 0, duration, volume, type = 'sine' } of notes) {
    const time = start + at;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration);
    envelope.gain.setValueAtTime(0.001, time);
    envelope.gain.exponentialRampToValueAtTime(volume, time + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(time);
    oscillator.stop(time + duration);
  }
}
