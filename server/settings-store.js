import { join, dirname } from 'node:path';
import { readFile } from 'node:fs/promises';
import { gameById, games, isSocialRoom } from '../shared/games.js';
import { hashPassword, verifyPassword, writeAuthFile } from './auth-store.js';

const defaultMusic = { url: '', username: '', password: '', bitrate: 192 };
const defaultVoice = { url: '', appId: '', secret: '' };
const defaultPolicy = { enabled: true, password: null, capacity: 16 };
const secretText = (value, max = 256) => typeof value === 'string' && Buffer.byteLength(value) <= max;
function serviceUrl(value, preserveTrailingSlash = false) {
  if (value === '') return '';
  let url;
  try { url = new URL(value); } catch { throw new Error('请输入有效的 HTTP 或 HTTPS 服务地址'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || value.length > 1024)
    throw new Error('服务地址不能包含账号、密码、查询参数或片段');
  return preserveTrailingSlash ? url.href : url.href.replace(/\/+$/, '');
}

export async function loadSettings(authPath, voiceEnv = {}) {
  const file = join(dirname(authPath), 'settings.json');
  let data = { music: defaultMusic, voice: null, rooms: {} };
  try {
    const stored = JSON.parse(await readFile(file, 'utf8'));
    data = { music: { ...defaultMusic, ...stored.music }, voice: stored.voice ? { ...defaultVoice, ...stored.voice } : null, rooms: stored.rooms ?? {} };
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('管理配置无法读取，请检查私有 settings.json');
  }
  let writing = false;
  const policy = id => ({ ...defaultPolicy, ...data.rooms[id] });
  const music = () => data.music;
  const voice = () => data.voice ?? { ...defaultVoice, ...voiceEnv };
  const configured = () => Boolean(music().url && music().username && music().password);
  function publicPolicy(id) {
    const p = policy(id);
    return { enabled: p.enabled, passwordRequired: Boolean(p.password), capacity: p.capacity,
      ...(id === 'music-room' && { configured: configured() }) };
  }
  function publicView() {
    const { password, ...m } = music();
    const { secret, ...v } = voice();
    return { music: { ...m, hasPassword: Boolean(password) }, voice: { ...v, hasSecret: Boolean(secret), source: data.voice ? 'settings' : 'environment' },
      rooms: Object.fromEntries(games.filter(g => g.available).map(g => [g.id, publicPolicy(g.id)])) };
  }
  async function save(next) {
    if (writing) throw new Error('配置正在保存，请稍后再试');
    writing = true;
    try {
      await writeAuthFile(file, next);
      data = next;
    } finally { writing = false; }
  }
  function musicInput(input = {}) {
    const current = music();
    const url = serviceUrl(input.url ?? current.url);
    const username = input.username ?? current.username;
    const password = input.clearPassword === true ? '' : input.password || current.password;
    const bitrate = Number(input.bitrate ?? current.bitrate);
    if (!secretText(username) || !secretText(password) || ![0, 96, 128, 192, 256, 320].includes(bitrate))
      throw new Error('音乐服务配置无效');
    return { url, username: username.trim(), password, bitrate };
  }
  async function saveMusic(input) { await save({ ...data, music: musicInput(input) }); }
  async function saveVoice(input = {}) {
    if (input.useEnvironment === true) return save({ ...data, voice: null });
    const current = voice();
    const url = serviceUrl(input.url ?? current.url, true);
    const appId = input.appId ?? current.appId;
    const secret = input.clearSecret === true ? '' : input.secret || current.secret;
    if (!secretText(appId) || !secretText(secret, 2048)) throw new Error('语音服务配置无效');
    await save({ ...data, voice: { url, appId, secret } });
  }
  async function saveRoom(id, input = {}) {
    if (!gameById.get(id)?.available) throw new Error('未知房间类型');
    const current = policy(id);
    const enabled = typeof input.enabled === 'boolean' ? input.enabled : current.enabled;
    let password = current.password;
    if (input.clearPassword === true) password = null;
    else if (input.password !== undefined && input.password !== '') {
      if (!secretText(input.password) || input.password.trim().length < 4) throw new Error('创建口令至少 4 个字符，最多 256 字节');
      password = await hashPassword(input.password);
      // Do not overwrite unrelated settings if another operation saved while hashing.
      if (policy(id).password !== current.password) throw new Error('创建口令已变更，请刷新后重试');
    }
    const capacity = isSocialRoom(id) ? Number(input.capacity ?? current.capacity) : 16;
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > 16) throw new Error('人数上限须为 2–16 人');
    await save({ ...data, rooms: { ...data.rooms, [id]: { enabled, password, capacity } } });
  }
  async function authorizeCreation(id, password) {
    const p = policy(id);
    if (!p.enabled) throw new Error('管理员已关闭此类房间的创建');
    if (id === 'music-room' && !configured()) throw new Error('音乐服务尚未配置，请联系管理员');
    if (p.password && (!secretText(password) || !await verifyPassword(password, p.password))) throw new Error('请填写正确的创建口令');
    if (policy(id).password !== p.password || !policy(id).enabled) throw new Error('房间创建设置已更新，请重试');
  }
  return { music, voice, configured, publicPolicy, publicView, musicInput, saveMusic, saveVoice, saveRoom, authorizeCreation };
}
