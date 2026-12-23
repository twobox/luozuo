import { createHash, randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAX_JSON = 2 * 1024 * 1024;
const text = (v, n = 300) => typeof v === 'string' ? v.slice(0, n) : '';
export const validMediaId = v => typeof v === 'string' && v.length > 0 && v.length <= 256 && !/[\u0000-\u001f\u007f]/.test(v);
const list = v => Array.isArray(v) ? v : [];
export function sanitizeSong(song) {
  if (!validMediaId(song?.id) || !Number.isFinite(Number(song.duration)) || Number(song.duration) <= 0 || Number(song.duration) > 86400) return null;
  return { id: song.id, title: text(song.title) || '未知歌曲', artist: text(song.artist) || '未知歌手', album: text(song.album),
    cover: validMediaId(song.coverArt) ? song.coverArt : '', duration: Number(song.duration) };
}

// Normalize line-level OpenSubsonic lyrics, including the LRC offset (ms).
// Keep a small, bounded JSON payload and never expose the upstream response.
export function sanitizeLyrics(result) {
  const variants = list(result?.lyricsList?.structuredLyrics).slice(0, 16).flatMap(item => {
    if (!item || ['translation', 'pronunciation'].includes(item.kind)) return [];
    const offset = Number.isFinite(item.offset) ? item.offset : 0;
    const lines = list(item.line).slice(0, 500).flatMap(line => {
      if (typeof line?.value !== 'string' || !line.value.trim()) return [];
      return [{ text: text(line.value, 500), start: Number.isFinite(line.start) ? Math.max(0, line.start - offset) / 1000 : null }];
    });
    if (!lines.length) return [];
    const synced = item.synced === true && lines.every(line => line.start !== null);
    return [{ synced, lines: synced ? lines.sort((a, b) => a.start - b.start) : lines.map(line => ({ text: line.text, start: null })) }];
  });
  return variants.find(item => item.synced) ?? variants[0] ?? null;
}

export function navidrome(config) {
  function url(endpoint, args = {}) {
    if (!config.url || !config.username || !config.password) throw new Error('音乐服务尚未配置');
    const salt = randomBytes(12).toString('hex');
    const token = createHash('md5').update(config.password + salt).digest('hex');
    const url = new URL(config.url.replace(/\/+$/, '') + '/rest/' + endpoint + '.view');
    url.search = new URLSearchParams({ u: config.username, t: token, s: salt, v: '1.16.1', c: 'luozuo', f: 'json', ...args });
    return url;
  }
  async function response(endpoint, args, options = {}) {
    try {
      return await fetch(url(endpoint, args), { redirect: 'error', signal: options.signal ?? AbortSignal.timeout(5000), headers: options.headers });
    } catch { throw new Error('无法连接音乐服务器，请检查服务地址及网络'); }
  }
  async function api(endpoint, args) {
    const res = await response(endpoint, args);
    try {
      if (!res.ok) throw new Error();
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > MAX_JSON) throw new Error();
        chunks.push(Buffer.from(chunk));
      }
      const result = JSON.parse(Buffer.concat(chunks).toString())['subsonic-response'];
      if (result?.status !== 'ok') {
        if ([40, 41, 50].includes(Number(result?.error?.code))) throw new Error('音乐服务账号、密码或权限无效');
        throw new Error('音乐服务器未能完成请求');
      }
      return result;
    } catch (error) {
      if (error.message.startsWith('音乐服务')) throw error;
      throw new Error('音乐服务器返回了无效响应');
    }
  }
  const songs = items => list(items).map(sanitizeSong).filter(Boolean);
  const album = item => validMediaId(item?.id) ? { id: item.id, name: text(item.name || item.title), artist: text(item.artist), count: Math.max(0, Number(item.songCount) || 0), cover: validMediaId(item.coverArt) ? item.coverArt : '' } : null;
  const artist = item => validMediaId(item?.id) ? { id: item.id, name: text(item.name), count: Math.max(0, Number(item.albumCount) || 0), cover: validMediaId(item.coverArt) ? item.coverArt : '' } : null;
  const page = (items, offset, size) => ({ items: items.slice(offset, offset + size), hasMore: items.length > offset + size });
  const remotePage = (items, size, map) => ({ items: items.slice(0, size).map(map).filter(Boolean), hasMore: items.length > size });
  const checkId = id => { if (!validMediaId(id)) throw new Error('无效曲库项目'); };
  return {
    async test() {
      await api('ping');
      const result = await api('getMusicFolders');
      return { libraries: list(result.musicFolders?.musicFolder).map(folder => ({ id: String(folder.id), name: text(folder.name) })) };
    },
    async search(query, offset = 0, size = 40) {
      if (typeof query !== 'string' || !query.trim() || query.length > 120) throw new Error('请输入歌曲、歌手或专辑名称');
      const result = await api('search3', { query: query.trim(), songCount: String(size + 1), songOffset: String(offset), albumCount: '0', artistCount: '0' });
      return remotePage(list(result.searchResult3?.song), size, sanitizeSong);
    },
    async random() { return songs((await api('getRandomSongs', { size: '24' })).randomSongs?.song).slice(0, 24); },
    async playlists(offset = 0, size = 40) {
      const items = list((await api('getPlaylists')).playlists?.playlist).filter(p => validMediaId(p.id))
        .map(p => ({ id: p.id, name: text(p.name), count: Math.max(0, Number(p.songCount) || 0) }));
      return page(items, offset, size);
    },
    async playlist(id) {
      checkId(id);
      return songs((await api('getPlaylist', { id })).playlist?.entry);
    },
    async artists(offset, size) {
      const data = await api('getArtists');
      return page(list(data.artists?.index).flatMap(index => list(index.artist)).map(artist).filter(Boolean), offset, size);
    },
    async albums(offset, size) {
      const data = await api('getAlbumList2', { type: 'alphabeticalByName', offset: String(offset), size: String(size + 1) });
      return remotePage(list(data.albumList2?.album), size, album);
    },
    async artistAlbums(id, offset, size) {
      checkId(id);
      const data = await api('getArtist', { id });
      return page(list(data.artist?.album).map(album).filter(Boolean), offset, size);
    },
    async albumTracks(id) {
      checkId(id);
      return songs((await api('getAlbum', { id })).album?.song);
    },
    async song(id) {
      if (!validMediaId(id)) throw new Error('无效歌曲');
      const song = sanitizeSong((await api('getSong', { id })).song);
      if (!song || song.id !== id) throw new Error('歌曲不可用');
      return song;
    },
    async lyrics(id) {
      checkId(id);
      return sanitizeLyrics(await api('getLyricsBySongId', { id }));
    },
    async media(req, res, endpoint, id, register = () => () => {}) {
      const controller = new AbortController();
      const release = register(() => controller.abort());
      const abort = () => controller.abort();
      res.on('close', abort);
      const connectTimer = setTimeout(abort, 8000);
      try {
        const range = req.headers.range;
        if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return res.sendStatus(416);
        const args = endpoint === 'stream' ? { id, maxBitRate: String(config.bitrate), format: config.bitrate ? 'mp3' : 'raw' } : { id, size: '320' };
        const upstream = await response(endpoint, args, { signal: controller.signal, headers: range ? { Range: range, 'Accept-Encoding': 'identity' } : { 'Accept-Encoding': 'identity' } });
        clearTimeout(connectTimer);
        if (controller.signal.aborted) return res.destroy();
        if (upstream.status === 416) { if (upstream.headers.has('content-range')) res.set('Content-Range', upstream.headers.get('content-range')); return res.sendStatus(416); }
        const type = upstream.headers.get('content-type') || '';
        if (!upstream.ok || !upstream.body || (endpoint === 'stream' ? !/^audio\/|^application\/octet-stream/i.test(type) : !/^image\/(?:jpeg|png|webp|gif|avif)(?:;|$)/i.test(type))) {
          await upstream.body?.cancel();
          return res.sendStatus(502);
        }
        res.status(upstream.status).set({ 'Cache-Control': 'private, no-store', 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no' });
        for (const key of ['content-range', 'accept-ranges', 'content-length']) {
          if (upstream.headers.has(key) && !upstream.headers.has('content-encoding')) res.set(key, upstream.headers.get(key));
        }
        await pipeline(Readable.fromWeb(upstream.body), res);
      } catch {
        if (!res.headersSent && !res.destroyed) res.sendStatus(502);
        else if (!res.destroyed) res.destroy();
      } finally {
        clearTimeout(connectTimer);
        res.off('close', abort);
        release();
      }
    },
  };
}
