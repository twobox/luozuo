import { useEffect, useRef, useState } from 'react';
import { gameAudioLevel, playGameNotes, playGameSfx, playGameVoice, setGameAudioLevel, speakGameText, unlockGameAudio } from './gameAudio.js';

const stone = [
  { type: 'triangle', frequency: 480, endFrequency: 160, duration: 0.062, volume: 0.22 },
  { type: 'triangle', frequency: 1000, endFrequency: 390, duration: 0.032, volume: 0.075 },
];
const yourTurn = [
  { frequency: 740, duration: 0.115, volume: 0.085 },
  { frequency: 988, at: 0.065, duration: 0.13, volume: 0.06 },
];
const win = [
  { frequency: 523, duration: 0.14, volume: 0.1 },
  { frequency: 659, at: 0.08, duration: 0.15, volume: 0.09 },
  { frequency: 784, at: 0.16, duration: 0.24, volume: 0.08 },
];
const finish = [
  { frequency: 622, duration: 0.14, volume: 0.085 },
  { frequency: 466, at: 0.085, duration: 0.2, volume: 0.075 },
];

function boardActionNotes(state, before) {
  return before && state.moves > before.moves ? stone : null;
}

export function useGameSound({
  match, connected, myTurn, selfId,
  actionNotes = boardActionNotes, actionSpeech = null,
  won = match?.result?.winnerId === selfId, previewNotes = stone,
}) {
  const [level, setLevelState] = useState(gameAudioLevel);
  const enabled = level > 0;
  const previous = useRef(null);
  const previewTimer = useRef(null);

  useEffect(() => () => clearTimeout(previewTimer.current), []);

  useEffect(() => {
    const before = previous.current;
    if (connected && before && !before.connected && before.match === match) return;
    previous.current = { connected, match };
    if (!connected || !before?.connected || !match) return;

    const pastMatch = before.match;
    const starting = !pastMatch || (pastMatch.result && !match.result);
    const ended = pastMatch && !pastMatch.result && match.result;
    const notes = actionNotes(match.state, starting ? undefined : pastMatch.state);
    const speech = actionSpeech?.(match.state, starting ? undefined : pastMatch.state, match.result);
    const hasSpeech = Boolean(speech && (typeof speech === 'string' || speech.voice || speech.text));
    const delay = hasSpeech ? 0.72 : (notes ? Math.max(...notes.map(note => (note.at ?? 0) + note.duration)) + 0.16 : 0.25);
    if (speech) {
      if (typeof speech === 'string') {
        if (notes) playGameNotes(notes);
        speakGameText(speech);
      } else {
        if (speech.sfx) playGameSfx(speech.sfx, 0.72, speech.sfxDurationMs ?? 0);
        else if (notes) playGameNotes(notes);
        if (speech.voice || speech.text) playGameVoice(speech.voice, speech.text);
      }
    } else if (notes) {
      playGameNotes(notes);
    }
    if (ended) playGameNotes(won ? win : finish, delay);
    else if (myTurn && (starting || notes)) playGameNotes(yourTurn, delay);
  }, [actionNotes, actionSpeech, connected, match, myTurn, won]);

  function setLevel(nextLevel) {
    setGameAudioLevel(nextLevel);
    const updated = gameAudioLevel();
    setLevelState(updated);
    clearTimeout(previewTimer.current);
    if (updated > 0) {
      // Unlock during the gesture, but preview only once after the slider settles.
      void unlockGameAudio();
      previewTimer.current = setTimeout(() => playGameNotes(previewNotes), 150);
    }
  }

  function toggle() {
    setLevel(enabled ? 0 : 4);
  }

  return { enabled, level, setLevel, toggle };
}
