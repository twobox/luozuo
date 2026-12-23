import { randomUUID } from 'node:crypto';
import { navidrome } from './navidrome.js';

export const musicPermissionKeys = ['add', 'play', 'skip', 'seek', 'reorder', 'remove'];
export function createMusicRoom() {
  return { current: null, queue: [], history: [], paused: true, position: 0, at: Date.now(), version: 0,
    permissions: Object.fromEntries(musicPermissionKeys.map(key => [key, true])), covers: new Set(), timer: null };
}
export const positionAt = (music, now = Date.now()) => Math.min(music.current?.duration ?? 0, Math.max(0, music.position + (music.paused ? 0 : (now - music.at) / 1000)));
export function musicView(music) {
  const { current, queue, paused, position, at, version, permissions, history } = music;
  return { current, queue, paused, position, at, version, permissions, canPrevious: history.length > 0, serverNow: Date.now() };
}
function setPlayback(music, current, paused, position = 0) {
  music.current = current; music.paused = !current || paused; music.position = position; music.at = Date.now(); music.version++;
}
function advance(music) {
  if (music.current) { music.history.push(music.current); if (music.history.length > 50) music.history.shift(); }
  setPlayback(music, music.queue.shift() ?? null, false);
}
export function stopMusic(music) { if (music) { clearTimeout(music.timer); music.timer = null; } }
export function syncMusic(room, publish) {
  const music = room.music;
  if (!music) return;
  stopMusic(music);
  if (![...room.members.values()].some(m => m.socketId && !m.bot)) {
    if (!music.paused) setPlayback(music, music.current, true, positionAt(music));
    return;
  }
  if (!music.current || music.paused) return;
  const version = music.version;
  music.timer = setTimeout(() => {
    if (music.version !== version || music.paused) return;
    advance(music);
    publish(room);
  }, Math.max(10, (music.current.duration - positionAt(music)) * 1000));
  music.timer.unref();
}
function allowed(room, member, key) {
  if (!room.music) throw new Error('请先进入音乐房');
  if (room.hostId !== member.id && !room.music.permissions[key]) throw new Error('房主未开放此操作');
}
function rememberCovers(music, tracks) {
  for (const track of tracks) if (track.cover) music.covers.add(track.cover);
  while (music.covers.size > 600) music.covers.delete(music.covers.values().next().value);
}
export function allowedCover(music, id) {
  return music.covers.has(id) || [music.current, ...music.queue].some(item => item?.cover === id);
}
export async function musicBrowse(room, member, payload, config, stillMember) {
  allowed(room, member, 'add');
  if (member.musicBrowsing) throw new Error('请等待上一次查询完成');
  member.musicBrowsing = true;
  try {
    const currentConfig = config();
    const state = room.music;
    const client = navidrome(currentConfig);
    if (payload.kind === 'playlists') {
      const playlists = await client.playlists();
      if (!stillMember() || room.music !== state) throw new Error('房间或音乐服务已变更，请重试');
      allowed(room, member, 'add');
      return { playlists };
    }
    const tracks = payload.kind === 'playlist' ? await client.playlist(payload.id) : payload.kind === 'random' ? await client.random() : await client.search(payload.query);
    if (!stillMember() || room.music !== state) throw new Error('房间或音乐服务已变更，请重试');
    allowed(room, member, 'add');
    rememberCovers(room.music, tracks);
    return { tracks };
  } finally { member.musicBrowsing = false; }
}
export async function musicAction(room, member, payload, config, stillMember, publish) {
  const m = room.music;
  if (!m) throw new Error('请先进入音乐房');
  const action = payload.action;
  if (action === 'permissions') {
    if (room.hostId !== member.id) throw new Error('只有房主可以设置成员权限');
    for (const key of musicPermissionKeys) if (typeof payload.permissions?.[key] === 'boolean') m.permissions[key] = payload.permissions[key];
  } else if (action === 'add') {
    allowed(room, member, 'add');
    if (member.musicAdding) throw new Error('请等待上一次点歌完成');
    if (m.queue.length >= 100) throw new Error('播放队列已满');
    member.musicAdding = true;
    let song;
    try { song = await navidrome(config()).song(payload.id); } finally { member.musicAdding = false; }
    if (!stillMember() || room.music !== m) throw new Error('房间或音乐服务已变更，请重试');
    allowed(room, member, 'add');
    if (m.queue.length >= 100) throw new Error('播放队列已满');
    const track = { ...song, itemId: randomUUID(), requestedBy: member.name };
    rememberCovers(m, [track]);
    if (!m.current) setPlayback(m, track, false);
    else m.queue.push(track);
  } else if (['play', 'pause', 'next', 'previous', 'seek'].includes(action)) {
    allowed(room, member, action === 'play' || action === 'pause' ? 'play' : action === 'seek' ? 'seek' : 'skip');
    if (payload.version !== m.version) throw new Error('播放状态已更新，请重试');
    if (!m.current && action !== 'previous') throw new Error('当前没有歌曲');
    if (action === 'next') advance(m);
    else if (action === 'previous') {
      if (!m.history.length) throw new Error('没有上一首');
      if (m.current) m.queue.unshift(m.current);
      setPlayback(m, m.history.pop(), false);
    } else if (action === 'seek') {
      if (!Number.isFinite(payload.position)) throw new Error('无效播放进度');
      setPlayback(m, m.current, m.paused, Math.max(0, Math.min(m.current.duration - 0.1, payload.position)));
    } else if (action === 'play' && m.paused) setPlayback(m, m.current, false, positionAt(m));
    else if (action === 'pause' && !m.paused) setPlayback(m, m.current, true, positionAt(m));
  } else if (action === 'remove' || action === 'reorder') {
    allowed(room, member, action);
    const index = m.queue.findIndex(item => item.itemId === payload.itemId);
    if (index < 0) throw new Error('歌曲已不在队列中');
    if (action === 'remove') m.queue.splice(index, 1);
    else {
      const to = payload.to === 'top' ? 0 : index + (payload.to === 'up' ? -1 : payload.to === 'down' ? 1 : 0);
      if (to >= 0 && to < m.queue.length && to !== index) m.queue.splice(to, 0, m.queue.splice(index, 1)[0]);
    }
  } else throw new Error('未知音乐操作');
  publish(room);
}
