import { useEffect, useState } from 'react';
import { gameBgmEnabled, setGameBgmEnabled, startGameBgm, stopGameBgm } from './gameAudio.js';

export function useGameBgm({ src, active = true, volume = 0.28 }) {
  const [enabled, setEnabled] = useState(gameBgmEnabled);

  useEffect(() => {
    if (active && src) startGameBgm(src, volume);
    else stopGameBgm();
    return () => stopGameBgm();
  }, [active, src, volume]);

  function toggle() {
    const next = !enabled;
    setGameBgmEnabled(next);
    setEnabled(next);
    if (next && active && src) startGameBgm(src, volume);
  }

  return { enabled, toggle };
}
