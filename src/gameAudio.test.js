import assert from 'node:assert/strict';
import test from 'node:test';

let moduleId = 0;

function mockGlobal(t, key, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  });
}

async function loadAudio(t, saved = {}) {
  const storage = new Map(Object.entries(saved));
  mockGlobal(t, 'localStorage', {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
  });
  const audio = await import(`./gameAudio.js?test=${++moduleId}`);
  return { audio, storage };
}

test('existing levels and defaults keep their original volume', async t => {
  const { audio } = await loadAudio(t, {
    'luozuo.game-sound-level': '1',
    'luozuo.game-bgm-level': '2',
  });
  assert.equal(audio.gameVolumePercent(audio.gameAudioLevel()), 25);
  assert.equal(audio.gameVolumePercent(audio.gameBgmLevel()), 50);
  assert.equal(audio.gameVolumeLabel(0), '静音');
  assert.equal(audio.gameVolumeLabel(4), '100%');
  for (let percent = 0; percent <= 100; percent += 1) {
    assert.equal(audio.gameVolumePercent(audio.gameVolumeLevelFromPercent(percent)), percent);
  }
});

test('legacy mute and default music are respected', async t => {
  const { audio } = await loadAudio(t, { 'luozuo.game-sound': 'off' });
  assert.equal(audio.gameAudioEnabled(), false);
  assert.equal(audio.gameAudioLevel(), 0);
  assert.equal(audio.gameVolumePercent(audio.gameBgmLevel()), 50);
});

test('one-percent settings persist, reload and clamp safely', async t => {
  const { audio, storage } = await loadAudio(t);
  audio.setGameAudioLevel(audio.gameVolumeLevelFromPercent(1));
  audio.setGameBgmLevel(audio.gameVolumeLevelFromPercent(37));
  assert.equal(audio.gameAudioLevel(), 0.04);
  assert.equal(audio.gameBgmLevel(), 1.48);
  assert.equal(storage.get('luozuo.game-sound-level'), '0.04');
  assert.equal(storage.get('luozuo.game-bgm-level'), '1.48');
  const reloaded = await import(`./gameAudio.js?test=${++moduleId}`);
  assert.equal(reloaded.gameAudioLevel(), 0.04);
  assert.equal(reloaded.gameBgmLevel(), 1.48);
  audio.setGameAudioLevel(17);
  audio.setGameBgmLevel(-1);
  assert.equal(audio.gameAudioLevel(), 4);
  assert.equal(audio.gameBgmLevel(), 0);
  assert.equal(audio.gameBgmEnabled(), false);
});

test('fine settings scale recorded audio and speech, and mute still stops playback', async t => {
  const players = new Map();
  mockGlobal(t, 'Audio', class {
    dataset = {};
    paused = true;
    constructor(src) { players.set(src, this); }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  });
  let utterance;
  mockGlobal(t, 'window', { speechSynthesis: {
    cancel() {}, speak(value) { utterance = value; },
  } });
  mockGlobal(t, 'SpeechSynthesisUtterance', class {});
  const { audio } = await loadAudio(t);
  audio.setGameAudioLevel(audio.gameVolumeLevelFromPercent(13));
  audio.playGameSfx('sfx', 0.5);
  audio.playGameVoice('voice');
  audio.speakGameText('测试');
  assert.equal(players.get('sfx').volume, 0.5 * 0.13);
  assert.equal(players.get('voice').volume, 0.95 * 0.13);
  assert.equal(utterance.volume, 0.95 * 0.13);
  audio.setGameAudioLevel(0);
  assert.equal(players.get('sfx').paused, true);
  assert.equal(players.get('voice').paused, true);
  audio.startGameBgm('bgm', 0.25);
  audio.setGameBgmLevel(audio.gameVolumeLevelFromPercent(13));
  assert.equal(players.get('bgm').volume, 0.25 * 0.26);
  audio.setGameBgmLevel(0);
  assert.equal(players.get('bgm').paused, true);
});
