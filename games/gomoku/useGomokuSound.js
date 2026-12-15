import { useEffect, useRef, useState } from 'react';
import { gameAudioEnabled, playGameNotes, setGameAudioEnabled, unlockGameAudio } from '../../src/gameAudio.js';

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

export function useGomokuSound({ match, connected, myTurn, selfId }) {
  const [enabled, setEnabled] = useState(gameAudioEnabled);
  const previous = useRef(null);

  useEffect(() => {
    const before = previous.current;
    if (connected && before && !before.connected && before.match === match) return;
    previous.current = { connected, match };
    if (!connected || !before?.connected || !match) return;

    const pastMatch = before.match;
    const starting = !pastMatch || (pastMatch.result && !match.result);
    const placed = !starting && match.state.moves > pastMatch.state.moves;
    const ended = pastMatch && !pastMatch.result && match.result;
    const delay = placed ? 0.085 : 0;
    if (placed) playGameNotes(stone);
    if (ended) playGameNotes(match.result.winnerId === selfId ? win : finish, delay);
    else if (myTurn && (starting || placed)) playGameNotes(yourTurn, delay);
  }, [connected, match, myTurn, selfId]);

  function toggle() {
    const next = !enabled;
    setGameAudioEnabled(next);
    setEnabled(next);
    if (next) void unlockGameAudio().then(() => playGameNotes(stone));
  }

  return { enabled, toggle };
}
