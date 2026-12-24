// Replace this example with the new game's own View.jsx. Not imported by the application.
import { Minimize2 } from 'lucide-react';

export function ExampleView({ room, connected, fullscreen }) {
  return <section className="play-panel placeholder-panel" aria-label="参考牌桌">
    <div className="play-status">
      <div role="status"><strong>{room.title}</strong></div>
      {fullscreen?.isFullscreen && (
        <button type="button" className="icon-button fullscreen-exit" aria-label="退出全屏" title="退出全屏"
          onClick={() => void fullscreen.toggleFullscreen()}><Minimize2 size={19} aria-hidden="true" /></button>
      )}
    </div>
    <p>{connected ? '在此接入独立游戏界面' : '正在连接…'}</p>
  </section>;
}
