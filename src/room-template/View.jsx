// Replace this example with the new game's own View.jsx. Not imported by the application.
export function ExampleView({ room, connected }) {
  return <section className="play-panel placeholder-panel" aria-label="参考牌桌">
    <h2>{room.title}</h2>
    <p>{connected ? '在此接入独立游戏界面' : '正在连接…'}</p>
  </section>;
}
