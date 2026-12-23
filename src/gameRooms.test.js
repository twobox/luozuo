import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { games } from '../shared/games.js';
import { gameRooms } from './gameRooms.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('所有开放游戏以及语音房都有各自的按需加载房间入口', () => {
  assert.deepEqual([...gameRooms.keys()].sort(), games.filter(game => game.available).map(game => game.id).sort());
  for (const id of gameRooms.keys()) {
    const room = read(`games/${id}/Room.jsx`);
    assert.ok(room.includes(`room-scope-${id}`));
    assert.match(room, /from '\.\/View\.jsx'/);
    assert.match(room, /import '\.\/room\.css'/);
    assert.doesNotMatch(room, /room-template|\/gameViews\.js/);
    assert.ok(existsSync(new URL(`../games/${id}/RoomUI.jsx`, import.meta.url)));
  }
  assert.doesNotMatch(read('src/gameRooms.js'), /room-template/);
});

test('游戏专属样式留在各自房间作用域，平台样式不包含各游戏牌桌规则', () => {
  const platform = read('src/styles.css');
  assert.doesNotMatch(platform, /\.(?:pdk|dd|nn|zjh|th|mj)-|\.room-grid|\.play-panel|\.board-stone/);
  for (const id of gameRooms.keys()) {
    const dir = new URL(`../games/${id}/`, import.meta.url);
    for (const file of readdirSync(dir).filter(name => name.endsWith('.css'))) {
      const css = read(`games/${id}/${file}`);
      assert.ok(css.includes(`:where(.room-scope-${id})`), id + '/' + file);
      assert.doesNotMatch(css, /room-scope-template/);
    }
  }
});

test('房间导航区仅由音乐房选择接入，参考模板不进入生产注册表', () => {
  const app = read('src/main.jsx');
  const header = read('src/components/Common.jsx');
  const styles = read('src/styles.css');
  assert.match(app, /roomHeaderRef=\{setRoomHeaderTarget\}/);
  assert.match(app, /<Room key=\{room.code\}[^\n]*roomHeaderTarget/);
  assert.match(header, /className="room-header-slot" ref=\{roomHeaderRef\}/);
  assert.match(header, /target \? createPortal\(children, target\) : children/);
  assert.match(styles, /\.room-header-slot:empty\s*\{\s*display:\s*none/);
  for (const id of gameRooms.keys()) {
    const room = read(`games/${id}/Room.jsx`);
    if (id === 'music-room') {
      assert.match(room, /<RoomHeaderContent target=\{roomHeaderTarget\}>/);
      assert.match(room, /className="room-scope-music-room music-header"/);
    } else {
      assert.doesNotMatch(room, /RoomHeaderContent|roomHeaderTarget/);
    }
  }
  const template = read('src/room-template/Room.jsx');
  assert.match(template, /<RoomHeaderContent target=\{roomHeaderTarget\}>/);
  assert.match(template, /className="room-scope-template template-header"/);
});
