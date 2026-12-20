import { useEffect, useState } from 'react';
import { gameBgmLevel, setGameBgmLevel, startGameBgm, stopGameBgm } from './gameAudio.js';

export function useGameBgm({ src, active = true, volume = 0.28 }) {
  const [level, setLevelState] = useState(gameBgmLevel);
  const enabled = level > 0;

  useEffect(() => {
    if (active && src) startGameBgm(src, volume);
    else stopGameBgm();
    return () => stopGameBgm();
  }, [active, src, volume]);

  function setLevel(nextLevel) {
    setGameBgmLevel(nextLevel);
    const updated = gameBgmLevel();
    setLevelState(updated);
    if (updated > 0 && active && src) startGameBgm(src, volume);
  }

  function toggle() {
    setLevel(enabled ? 0 : 2);
  }

  return { enabled, level, setLevel, toggle };
}
