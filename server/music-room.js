import { randomUUID } from 'node:crypto';
import { navidrome, validMediaId } from './navidrome.js';

export const musicPermissionKeys = ['add', 'play', 'skip', 'seek', 'reorder', 'remove', 'mode'];
export const musicModes = ['off', 'random', 'repeat-all', 'repeat-one'];
const queueLimit = 100;
const pageSize = 40;

export function createMusicRoom() {
  return { current: null, queue: [], history: [], paused: true, position: 0, at: Date.now(), version: 0, mode: 'off',
    permissions: Object.fromEntries(musicPermissionKeys.map(key => [key, true])), covers: new Set(), catalog: new Map(), timer: null, randomPending: null, notice: '', lyrics: new Map() };
}
export const positionAt = (music, now = Date.now()) => Math.min(music.current?.duration ?? 0, Math.max(0, music.position + (music.paused ? 0 : (now - music.at) / 1000)));
// Only the current song and the imminent next song can be streamed.
export function allowedStream(music, id) {
  return music.current?.id === id || (!music.paused && music.mode !== 'repeat-one' &&
    music.queue[0]?.id === id && music.current.duration - positionAt(music) <= 35);
}
export function musicView(music) {
  const { current, queue, paused, position, at, version, permissions, history, mode, randomPending, notice } = music;
  return { current, queue, paused, position, at, version, permissions, mode, filling: !!randomPending, notice, canPrevious: history.length > 0, serverNow: Date.now() };
}
function setPlayback(music, current, paused, position = 0) {
  music.current = current; music.paused = !current || paused; music.position = position; music.at = Date.now(); music.version++;
  music.randomPending = null; music.notice = '';
}
function online(room) { return [...room.members.values()].some(m => m.socketId && !m.bot); }
function makeTrack(song, by) { return { ...song, itemId: randomUUID(), requestedBy: by }; }
function remember(music, tracks) {
  for (const track of tracks) {
    if (track.cover) music.covers.add(track.cover);
    if (track.duration && validMediaId(track.id)) {
      music.catalog.delete(track.id); music.catalog.set(track.id, track);
    }
  }
  while (music.covers.size > 600) music.covers.delete(music.covers.values().next().value);
  while (music.catalog.size > 1000) music.catalog.delete(music.catalog.keys().next().value);
}
// The pending token prevents a slow random lookup from overwriting a user's
// new song, mode change, service reset, or a finished room.
function fillRandom(room, publish, config) {
  const m = room.music;
  if (!config || m.mode !== 'random' || m.current || m.randomPending || !online(room)) return;
  const token = {};
  m.randomPending = token; m.notice = '';
  void (async () => {
    let song;
    try {
      const songs = await navidrome(config()).random();
      const last = m.history.at(-1)?.id;
      const recent = new Set(m.history.slice(-8).map(t => t.id));
      song = songs.find(t => !recent.has(t.id)) ?? songs.find(t => t.id !== last) ?? songs[0];
    } catch { /* display a room-safe message, never upstream credentials */ }
    if (room.music !== m || m.randomPending !== token) return;
    m.randomPending = null;
    if (!online(room) || m.mode !== 'random' || m.current) return;
    if (song) { remember(m, [song]); setPlayback(m, makeTrack(song, '随机续播'), false); }
    else m.notice = '随机续播暂不可用，可以继续点歌或重试随机续播。';
    publish(room);
  })();
}
function advance(room, publish, config, natural = false) {
  const m = room.music;
  if (natural && m.mode === 'repeat-one' && m.current) {
    setPlayback(m, m.current, false); return;
  }
  if (m.current) {
    m.history.push(m.current); if (m.history.length > 50) m.history.shift();
    if (m.mode === 'repeat-all') m.queue.push(m.current);
  }
  setPlayback(m, m.queue.shift() ?? null, false);
  if (!m.current) fillRandom(room, publish, config);
}
export function stopMusic(music) { if (music) { clearTimeout(music.timer); music.timer = null; } }
export function syncMusic(room, publish, config) {
  const music = room.music;
  if (!music) return;
  stopMusic(music);
  if (!online(room)) {
    const grace = Math.max(0, ...[...room.members.values()].map(member => member.musicGraceUntil ?? 0));
    if (!music.paused && grace > Date.now()) {
      // A listener with a bounded background lease is still following the
      // room clock. Keep the authoritative queue moving during that lease,
      // rather than replaying a finished song on reconnect.
      const background = [...room.members.values()].some(member => member.musicListening && member.musicGraceUntil > Date.now());
      const remaining = music.current ? (music.current.duration - positionAt(music)) * 1000 : Infinity;
      const untilGrace = grace - Date.now();
      const advanceBeforeExpiry = background && !!music.current && remaining < untilGrace;
      const version = music.version;
      music.timer = setTimeout(() => {
        if (room.music !== music || music.version !== version) return;
        if (advanceBeforeExpiry && [...room.members.values()].some(member => member.musicListening && member.musicGraceUntil > Date.now())) advance(room, publish, config, true);
        publish(room);
      }, Math.max(10, advanceBeforeExpiry ? remaining : untilGrace + 1));
      music.timer.unref();
      return;
    }
    music.randomPending = null;
    if (!music.paused) setPlayback(music, music.current, true, positionAt(music));
    return;
  }
  if (!music.current) {
    if (music.mode === 'random' && !music.notice) fillRandom(room, publish, config);
    return;
  }
  if (music.paused) return;
  const version = music.version;
  music.timer = setTimeout(() => {
    if (room.music !== music || music.version !== version || music.paused) return;
    advance(room, publish, config, true);
    publish(room);
  }, Math.max(10, (music.current.duration - positionAt(music)) * 1000));
  music.timer.unref();
}
function allowed(room, member, key) {
  if (!room.music) throw new Error('请先进入音乐房');
  if (room.hostId !== member.id && !room.music.permissions[key]) throw new Error('房主未开放此操作');
}
export function allowedCover(music, id) {
  return music.covers.has(id) || [music.current, ...music.queue].some(item => item?.cover === id);
}
export async function musicBrowse(room, member, payload, config, stillMember) {
  allowed(room, member, 'add');
  if (member.musicBrowsing) throw new Error('请等待上一次查询完成');
  member.musicBrowsing = true;
  try {
    const offset = payload.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) throw new Error('无效浏览页码');
    const state = room.music;
    const client = navidrome(config());
    const { kind, id, query } = payload;
    let key = 'tracks', result;
    const localPage = items => ({ items: items.slice(offset, offset + pageSize), hasMore: items.length > offset + pageSize });
    if (kind === 'playlists') { key = 'playlists'; result = await client.playlists(offset, pageSize); }
    else if (kind === 'playlist') result = localPage(await client.playlist(id));
    else if (kind === 'artists') { key = 'artists'; result = await client.artists(offset, pageSize); }
    else if (kind === 'albums') { key = 'albums'; result = await client.albums(offset, pageSize); }
    else if (kind === 'artist') { key = 'albums'; result = await client.artistAlbums(id, offset, pageSize); }
    else if (kind === 'album') result = localPage(await client.albumTracks(id));
    else if (kind === 'random') result = { items: await client.random(), hasMore: false };
    else if (kind === 'search') result = await client.search(query, offset, pageSize);
    else throw new Error('未知曲库浏览操作');
    if (!stillMember() || room.music !== state) throw new Error('房间或音乐服务已变更，请重试');
    allowed(room, member, 'add');
    remember(state, result.items);
    return { [key]: result.items, hasMore: result.hasMore, nextOffset: offset + pageSize };
  } finally { member.musicBrowsing = false; }
}
export async function musicLyrics(room, member, payload, config, stillMember) {
  const m = room.music;
  if (!m || !validMediaId(payload.id) || m.current?.id !== payload.id) throw new Error('只能查看当前歌曲的歌词');
  const id = payload.id;
  let entry = m.lyrics.get(id);
  if (!entry || entry.expires <= Date.now()) {
    entry = { expires: Date.now() + 300000, promise: navidrome(config()).lyrics(id) };
    m.lyrics.set(id, entry);
    while (m.lyrics.size > 8) m.lyrics.delete(m.lyrics.keys().next().value);
  }
  let lyrics;
  try { lyrics = await entry.promise; }
  catch { if (m.lyrics.get(id) === entry) m.lyrics.delete(id); throw new Error('歌词暂不可用，请确认音乐服务器支持歌词接口后重试'); }
  if (!stillMember() || room.music !== m || m.current?.id !== id) throw new Error('当前歌曲已变更');
  return { lyrics };
}
export async function musicAction(room, member, payload, config, stillMember, publish) {
  const m = room.music;
  if (!m) throw new Error('请先进入音乐房');
  const action = payload.action;
  if (action === 'permissions') {
    if (room.hostId !== member.id) throw new Error('只有房主可以设置成员权限');
    for (const key of musicPermissionKeys) if (typeof payload.permissions?.[key] === 'boolean') m.permissions[key] = payload.permissions[key];
  } else if (action === 'mode') {
    allowed(room, member, 'mode');
    if (!musicModes.includes(payload.mode)) throw new Error('无效播放模式');
    if (m.mode !== payload.mode) { m.randomPending = null; m.notice = ''; m.mode = payload.mode; }
    if (m.mode === 'random' && !m.current) fillRandom(room, publish, config);
  } else if (action === 'add' || action === 'addBatch') {
    allowed(room, member, 'add');
    const next = payload.position === 'next';
    if (next) allowed(room, member, 'reorder');
    if (member.musicAdding) throw new Error('请等待上一次点歌完成');
    member.musicAdding = true;
    let songs;
    try {
      const client = navidrome(config());
      if (action === 'add') {
        // Still resolve single-song requests server-side, as before.
        songs = [await client.song(payload.id)];
      } else if (payload.playlistId !== undefined) {
        songs = await client.playlist(payload.playlistId);
      } else if (payload.albumId !== undefined) {
        songs = await client.albumTracks(payload.albumId);
      } else {
        if (!Array.isArray(payload.ids) || !payload.ids.length || payload.ids.length > queueLimit || payload.ids.some(id => !validMediaId(id))) throw new Error('请选择 1–100 首歌曲');
        songs = payload.ids.map(id => m.catalog.get(id));
        if (songs.some(song => !song)) throw new Error('部分歌曲已过期，请刷新曲库后重试');
      }
    } finally { member.musicAdding = false; }
    if (!stillMember() || room.music !== m) throw new Error('房间或音乐服务已变更，请重试');
    allowed(room, member, 'add');
    if (next) allowed(room, member, 'reorder');
    if (!songs.length) throw new Error('没有可加入的歌曲');
    // Recheck against the live queue AFTER awaiting the upstream, including requests
    // from other members. Priority for a queued single song moves the existing item.
    if (action === 'add') {
      const id = songs[0].id;
      if (m.current?.id === id) throw new Error('这首歌正在播放');
      const index = m.queue.findIndex(track => track.id === id);
      if (index !== -1) {
        if (!next) throw new Error('这首歌已经点播');
        if (index > 0) m.queue.unshift(m.queue.splice(index, 1)[0]);
        publish(room);
        return;
      }
    }
    const seen = new Set([m.current?.id, ...m.queue.map(track => track.id)]);
    const fresh = songs.filter(song => {
      if (seen.has(song.id)) return false;
      seen.add(song.id);
      return true;
    });
    if (!fresh.length) throw new Error('所选歌曲均已点播');
    const remaining = queueLimit - m.queue.length + (m.current ? 0 : 1);
    if (fresh.length > remaining) throw new Error('队列最多等待 100 首，目前仅可加入 ' + remaining + ' 首，请分批点歌');
    const tracks = fresh.map(song => makeTrack(song, member.name));
    remember(m, tracks);
    if (!m.current) setPlayback(m, tracks.shift(), false);
    if (next) m.queue.unshift(...tracks);
    else m.queue.push(...tracks);
  } else if (['play', 'pause', 'next', 'previous', 'seek'].includes(action)) {
    allowed(room, member, action === 'play' || action === 'pause' ? 'play' : action === 'seek' ? 'seek' : 'skip');
    if (payload.version !== m.version) throw new Error('播放状态已更新，请重试');
    if (!m.current && action !== 'previous') throw new Error('当前没有歌曲');
    if (action === 'next') advance(room, publish, config);
    else if (action === 'previous') {
      if (!m.history.length) throw new Error('没有上一首');
      const previous = m.history.at(-1);
      // A song can have a new itemId if requested again after playback. Deduplicate
      // by song ID, not queue item ID, when stepping back into that history.
      const oldIndex = m.queue.findIndex(item => item.id === previous.id);
      const requeue = m.current && m.current.id !== previous.id;
      if (requeue && oldIndex === -1 && m.queue.length >= queueLimit) throw new Error('队列已满，请先移除一首');
      m.history.pop();
      if (oldIndex !== -1) m.queue.splice(oldIndex, 1);
      if (requeue) m.queue.unshift(m.current);
      setPlayback(m, previous, false);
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
    else if (payload.to === 'before' || payload.to === 'after') {
      const target = m.queue.find(item => item.itemId === payload.targetId);
      if (!target) throw new Error('目标歌曲已不在队列中');
      if (target.itemId !== payload.itemId) {
        const item = m.queue.splice(index, 1)[0];
        m.queue.splice(m.queue.indexOf(target) + (payload.to === 'after' ? 1 : 0), 0, item);
      }
    } else {
      const to = payload.to === 'top' ? 0 : index + (payload.to === 'up' ? -1 : payload.to === 'down' ? 1 : 0);
      if (to >= 0 && to < m.queue.length && to !== index) m.queue.splice(to, 0, m.queue.splice(index, 1)[0]);
    }
  } else throw new Error('未知音乐操作');
  publish(room);
}
