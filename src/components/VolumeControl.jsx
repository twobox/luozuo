import { useEffect, useRef, useState } from 'react';
import { Music, Volume1, Volume2, VolumeX } from 'lucide-react';

const LEVEL_LABELS = ['静音', '1 档', '2 档', '3 档', '4 档'];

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

  let Icon = Volume2;
  if (isBgm) Icon = Music;
  else if (muted) Icon = VolumeX;
  else if (level <= 2) Icon = Volume1;

  return (
    <div className="vol-control" ref={wrapRef}>
      <button
        type="button"
        className={'icon-button vol-trigger' + (muted ? ' vol-muted' : '') + (isBgm && muted ? ' vol-bgm-off' : '')}
        aria-label={`${title}（${LEVEL_LABELS[level] ?? ''}）`}
        aria-expanded={open}
        title={`${title}：${LEVEL_LABELS[level] ?? ''}`}
        onClick={() => setOpen(prev => !prev)}
      >
        <Icon size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="vol-popover" role="dialog" aria-label={title}>
          <input
            type="range"
            className="vol-slider"
            min={0}
            max={4}
            step={1}
            value={level}
            aria-label={title}
            onChange={event => onChange(Number(event.target.value))}
          />
        </div>
      )}
    </div>
  );
}
