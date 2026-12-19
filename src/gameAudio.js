const preference = 'luozuo.game-sound';
const bgmPreference = 'luozuo.game-bgm';
let context;
let output;
let activeVoice = null;
let activeSfx = null;
let activeSfxTimer = null;
let activeBgm = null;
let desiredBgm = null;
const audioCache = new Map();

function initialPreference(key = preference) {
  try { return localStorage.getItem(key) !== 'off'; }
  catch { return true; }
}

let enabled = initialPreference(preference);
let bgmEnabled = initialPreference(bgmPreference);

export function gameAudioEnabled() {
  return enabled;
}

export function setGameAudioEnabled(value) {
  enabled = value;
  if (output) output.gain.setValueAtTime(value ? 1 : 0, context.currentTime);
  if (!value) {
    if (activeSfxTimer) {
      clearTimeout(activeSfxTimer);
      activeSfxTimer = null;
    }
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
  const resume = () => {
    void unlockGameAudio();
    resumeGameBgm();
  };
  window.addEventListener('click', resume);
  window.addEventListener('keydown', resume);
  return () => {
    window.removeEventListener('click', resume);
    window.removeEventListener('keydown', resume);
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

export function playCardSelectSound(selected = true) {
  if (!enabled) return;
  const notes = selected
    ? [
      { type: 'triangle', frequency: 980, endFrequency: 620, duration: 0.032, volume: 0.14 },
      { type: 'sine', frequency: 1680, endFrequency: 920, duration: 0.018, volume: 0.055 },
    ]
    : [
      { type: 'triangle', frequency: 660, endFrequency: 400, duration: 0.03, volume: 0.11 },
    ];
  playGameNotes(notes);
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

export function playGameSfx(src, volume = 0.72, durationMs = 0) {
  if (!enabled || !src || typeof Audio === 'undefined') return;
  try {
    if (activeSfxTimer) {
      clearTimeout(activeSfxTimer);
      activeSfxTimer = null;
    }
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
    if (durationMs > 0) {
      const fadeMs = Math.min(110, Math.floor(durationMs * 0.25));
      const fadeStart = Math.max(40, durationMs - fadeMs);
      activeSfxTimer = setTimeout(() => {
        if (activeSfx !== audio) return;
        const steps = 5;
        let step = 0;
        const stepInterval = Math.max(12, Math.floor(fadeMs / steps));
        const fade = () => {
          if (activeSfx !== audio) return;
          step += 1;
          if (step >= steps) {
            try { audio.pause(); audio.currentTime = 0; audio.volume = volume; } catch { /* ignore */ }
            activeSfxTimer = null;
            return;
          }
          audio.volume = Math.max(0, volume * (1 - step / steps));
          activeSfxTimer = setTimeout(fade, stepInterval);
        };
        fade();
      }, fadeStart);
    }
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

export function gameBgmEnabled() {
  return bgmEnabled;
}

export function setGameBgmEnabled(value) {
  bgmEnabled = value;
  try { localStorage.setItem(bgmPreference, value ? 'on' : 'off'); }
  catch { /* The setting still applies in this tab. */ }
  if (!value) {
    if (activeBgm) {
      try { activeBgm.pause(); } catch { /* ignore */ }
    }
  } else {
    resumeGameBgm();
  }
}

export function startGameBgm(src, volume = 0.28) {
  desiredBgm = { src, volume };
  if (!bgmEnabled || !src || typeof Audio === 'undefined') return;
  if (activeBgm && activeBgm.dataset?.src === src) {
    activeBgm.volume = volume;
    if (activeBgm.paused) {
      const p = activeBgm.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    return;
  }
  if (activeBgm) {
    try { activeBgm.pause(); activeBgm.currentTime = 0; } catch { /* ignore */ }
  }
  const audio = cachedAudio(src);
  audio.dataset.src = src;
  audio.loop = true;
  audio.volume = volume;
  activeBgm = audio;
  const p = audio.play();
  if (p && typeof p.catch === 'function') p.catch(() => {});
}

export function resumeGameBgm() {
  if (!bgmEnabled || !desiredBgm) return;
  startGameBgm(desiredBgm.src, desiredBgm.volume);
}

export function stopGameBgm() {
  desiredBgm = null;
  if (activeBgm) {
    try { activeBgm.pause(); activeBgm.currentTime = 0; } catch { /* ignore */ }
    activeBgm = null;
  }
}
