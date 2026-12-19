const preference = 'luozuo.game-sound';
let context;
let output;
let activeVoice = null;
let activeSfx = null;
const audioCache = new Map();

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
  if (!value) {
    for (const player of [activeVoice, activeSfx]) {
      if (player) {
        try { player.pause(); player.currentTime = 0; } catch { /* ignore */ }
      }
    }
    activeVoice = null;
    activeSfx = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }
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

export function speakGameText(text) {
  if (!enabled || !text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 1.15;
    utterance.pitch = 1.0;
    utterance.volume = 0.95;
    const voices = synth.getVoices?.() ?? [];
    const zhVoice = voices.find(voice => /^zh(-CN|_CN)?/i.test(voice.lang))
      ?? voices.find(voice => /^zh/i.test(voice.lang));
    if (zhVoice) utterance.voice = zhVoice;
    synth.cancel();
    synth.speak(utterance);
  } catch {
    // Speech synthesis is optional and should never interrupt gameplay.
  }
}

function cachedAudio(src) {
  let audio = audioCache.get(src);
  if (!audio) {
    audio = new Audio(src);
    audio.preload = 'auto';
    audioCache.set(src, audio);
  }
  return audio;
}

export function playGameSfx(src, volume = 0.72) {
  if (!enabled || !src || typeof Audio === 'undefined') return;
  try {
    if (activeSfx) {
      activeSfx.pause();
      activeSfx.currentTime = 0;
    }
    const audio = cachedAudio(src);
    audio.currentTime = 0;
    audio.volume = volume;
    activeSfx = audio;
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') promise.catch(() => {});
  } catch {
    // Ignore playback blocks
  }
}

export function playGameVoice(src, fallbackText) {
  if (!enabled || typeof Audio === 'undefined') return;
  if (!src) {
    if (fallbackText) speakGameText(fallbackText);
    return;
  }
  try {
    if (activeVoice) {
      activeVoice.pause();
      activeVoice.currentTime = 0;
    }
    const audio = cachedAudio(src);
    audio.currentTime = 0;
    audio.volume = 0.95;
    activeVoice = audio;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (fallbackText) speakGameText(fallbackText);
      });
    }
  } catch {
    if (fallbackText) speakGameText(fallbackText);
  }
}
