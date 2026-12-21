const preference = 'luozuo.game-sound';
const bgmPreference = 'luozuo.game-bgm';
const soundLevelKey = 'luozuo.game-sound-level';
const bgmLevelKey = 'luozuo.game-bgm-level';
let context;
let output;
let activeVoice = null;
let activeSfx = null;
let activeSfxTimer = null;
let activeBgm = null;
let desiredBgm = null;
const audioCache = new Map();

function clampLevel(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  // Keep the existing 0–4 storage scale, but allow one-percent increments.
  return Math.round(Math.max(0, Math.min(4, n)) * 25) / 25;
}

export function gameVolumePercent(level) {
  return Math.round(level * 25);
}

export function gameVolumeLevelFromPercent(percent) {
  return clampLevel(Number(percent) / 25, 0);
}

export function gameVolumeLabel(level) {
  return level <= 0 ? '静音' : `${gameVolumePercent(level)}%`;
}

function initialLevel(levelKey, legacyKey, defaultOnLevel) {
  try {
    const saved = localStorage.getItem(levelKey);
    if (saved !== null) return clampLevel(saved, defaultOnLevel);
    return localStorage.getItem(legacyKey) === 'off' ? 0 : defaultOnLevel;
  } catch {
    return defaultOnLevel;
  }
}

let soundLevel = initialLevel(soundLevelKey, preference, 4);
let bgmLevel = initialLevel(bgmLevelKey, bgmPreference, 2);
let enabled = soundLevel > 0;
let bgmEnabled = bgmLevel > 0;

export function gameAudioLevel() {
  return soundLevel;
}

export function gameAudioEnabled() {
  return enabled;
}

export function setGameAudioLevel(value) {
  soundLevel = clampLevel(value, 4);
  enabled = soundLevel > 0;
  if (output && context) output.gain.setValueAtTime(soundLevel / 4, context.currentTime);
  if (!enabled) {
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
  try {
    localStorage.setItem(soundLevelKey, String(soundLevel));
    localStorage.setItem(preference, enabled ? 'on' : 'off');
  } catch { /* The setting still applies in this tab. */ }
}

export function setGameAudioEnabled(value) {
  setGameAudioLevel(value ? (soundLevel || 4) : 0);
}

export async function unlockGameAudio() {
  if (!enabled || context?.state === 'running') return;
  try {
    if (!context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      context = new AudioContext();
      output = context.createGain();
      output.gain.setValueAtTime(soundLevel / 4, context.currentTime);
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

export function playTurnSwitchSound(delay = 0.68) {
  if (!enabled) return;
  playGameNotes([
    { type: 'sine', frequency: 660, duration: 0.08, volume: 0.085 },
    { type: 'sine', frequency: 880, at: 0.065, duration: 0.11, volume: 0.075 },
  ], delay);
}

export function playCountdownBeep(secondsLeft = 3) {
  if (!enabled) return;
  const freq = secondsLeft <= 1 ? 1175 : 932;
  playGameNotes([
    { type: 'triangle', frequency: freq, duration: 0.13, volume: 0.38 },
    { type: 'sine', frequency: freq * 1.5, duration: 0.1, volume: 0.22 },
  ]);
}

export function speakGameText(text) {
  if (!enabled || !text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 1.15;
    utterance.pitch = 1.0;
    utterance.volume = 0.95 * (soundLevel / 4);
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
    const scaledVol = Math.max(0, Math.min(1, volume * (soundLevel / 4)));
    audio.currentTime = 0;
    audio.volume = scaledVol;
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
            try { audio.pause(); audio.currentTime = 0; audio.volume = scaledVol; } catch { /* ignore */ }
            activeSfxTimer = null;
            return;
          }
          audio.volume = Math.max(0, scaledVol * (1 - step / steps));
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
    audio.volume = Math.max(0, Math.min(1, 0.95 * (soundLevel / 4)));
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

export function gameBgmLevel() {
  return bgmLevel;
}

export function gameBgmEnabled() {
  return bgmEnabled;
}

export function setGameBgmLevel(value) {
  bgmLevel = clampLevel(value, 2);
  bgmEnabled = bgmLevel > 0;
  try {
    localStorage.setItem(bgmLevelKey, String(bgmLevel));
    localStorage.setItem(bgmPreference, bgmEnabled ? 'on' : 'off');
  } catch { /* The setting still applies in this tab. */ }
  if (!bgmEnabled) {
    if (activeBgm) {
      try { activeBgm.pause(); } catch { /* ignore */ }
    }
  } else {
    if (activeBgm && desiredBgm) {
      activeBgm.volume = Math.max(0, Math.min(1, desiredBgm.volume * (bgmLevel / 2)));
    }
    resumeGameBgm();
  }
}

export function setGameBgmEnabled(value) {
  setGameBgmLevel(value ? (bgmLevel || 2) : 0);
}

export function startGameBgm(src, volume = 0.28) {
  desiredBgm = { src, volume };
  if (!bgmEnabled || !src || typeof Audio === 'undefined') return;
  const scaled = Math.max(0, Math.min(1, volume * (bgmLevel / 2)));
  if (activeBgm && activeBgm.dataset?.src === src) {
    activeBgm.volume = scaled;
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
  audio.volume = scaled;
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
