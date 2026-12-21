import { useEffect, useRef, useState } from 'react';
import { Music, Volume1, Volume2, VolumeX } from 'lucide-react';
import { gameVolumeLabel, gameVolumeLevelFromPercent, gameVolumePercent } from '../../src/gameAudio.js';

export function VolumeControl({ kind = 'sound', level = 4, onChange }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = event => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = event => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const isBgm = kind === 'bgm';
  const title = isBgm ? '背景音乐' : '音效音量';
  const muted = level <= 0;
  const levelLabel = gameVolumeLabel(level);

  let Icon = Volume2;
  if (isBgm) Icon = Music;
  else if (muted) Icon = VolumeX;
  else if (level <= 2) Icon = Volume1;

  return (
    <div className="vol-control" ref={wrapRef}>
      <button
        type="button"
        className={'icon-button vol-trigger' + (muted ? ' vol-muted' : '') + (isBgm && muted ? ' vol-bgm-off' : '')}
        aria-label={`${title}（${levelLabel}）`}
        aria-expanded={open}
        title={`${title}：${levelLabel}`}
        onClick={() => setOpen(prev => !prev)}
      >
        <Icon size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="vol-popover" role="dialog" aria-label={title}>
          <div className="vol-popover-head"><span>{title}</span><strong>{levelLabel}</strong></div>
          <input
            type="range"
            className="vol-slider"
            min={0}
            max={100}
            step={1}
            value={gameVolumePercent(level)}
            aria-label={title}
            aria-valuetext={levelLabel}
            onChange={event => onChange(gameVolumeLevelFromPercent(event.target.value))}
          />
        </div>
      )}
    </div>
  );
}
