import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { validCode, SCORE_ROOM_ID } from '../shared/games.js';

export const SCORE_IDLE = 24 * 60 * 60_000;
export const SCORE_VIEWERS = 4;
export const MAX_POINTS = 999999;
export const MAX_ENTRIES = 500;
export const isScorePlayer = member => member?.scoreRole === 'player';
export const makeScore = () => ({ round: randomUUID(), number: 1, startedAt: Date.now(), endedAt: null, entries: [], previous: [] });
export function totals(score, players) {
  const result = Object.fromEntries(players.map(p => [p.id, 0]));
  for (const entry of score.entries) {
    if (entry.undo?.status === 'approved') continue;
    for (const { to, points } of entry.items) {
      result[entry.from] = (result[entry.from] ?? 0) - points;
      result[to] = (result[to] ?? 0) + points;
    }
  }
  return result;
}
export function scoreView(room) {
  const players = [...room.members.values()].filter(isScorePlayer);
  return { ...room.score, totals: totals(room.score, players), capacity: room.capacity, maxEntries: MAX_ENTRIES, maxPoints: MAX_POINTS };
}
const fail = text => { throw new Error(text); };
export function nextScore(room, member, payload, now = Date.now()) {
  if (!room.score || !isScorePlayer(member)) fail('仅计分玩家可以操作');
  const { action, round, requestId, items, entryId } = payload;
  const state = room.score;
  if (round !== state.round) fail('计分场次已更新，请重新操作');
  const players = [...room.members.values()].filter(isScorePlayer);
  if (action === 'transfer') {
    if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)) fail('无效操作编号');
    if (!Array.isArray(items) || !items.length || items.length > players.length - 1) fail('请选择收分玩家');
    const seen = new Set();
    const clean = items.map(item => {
      const { to, points } = item ?? {};
      if (typeof to !== 'string' || to === member.id || seen.has(to) || !isScorePlayer(room.members.get(to))) fail('收分玩家无效或重复');
      if (!Number.isInteger(points) || points < 1 || points > MAX_POINTS) fail('分数须为 1–999999 的整数');
      seen.add(to); return { to, points };
    });
    const existing = state.entries.find(e => e.from === member.id && e.requestId === requestId);
    if (existing) {
      if (JSON.stringify(existing.items) !== JSON.stringify(clean)) fail('该操作编号已用于其他付分');
      return state;
    }
    if (state.endedAt) fail('本场已结束');
    if (state.entries.length >= MAX_ENTRIES) fail('已达本场记录上限，请结束并开始新场次');
    return { ...state, entries: [...state.entries, { id: randomUUID(), requestId, from: member.id, items: clean, at: now }] };
  }
  if (action === 'finish') {
    if (room.hostId !== member.id) fail('只有房主可以结束场次');
    if (state.endedAt) return state;
    if (state.entries.some(e => e.undo?.status === 'pending')) fail('还有待处理的撤销申请，请先处理');
    return { ...state, endedAt: now };
  }
  if (action === 'restart') {
    if (room.hostId !== member.id || !state.endedAt) fail('只有房主可以在结束后开始新场次');
    const scores = totals(state, players);
    const summary = { number: state.number, startedAt: state.startedAt, endedAt: state.endedAt, count: state.entries.length, players: players.map(p => ({ id:p.id,name:p.name,score:scores[p.id] })) };
    return { ...makeScore(), number: state.number + 1, startedAt: now, previous: [summary, ...state.previous].slice(0, 5) };
  }
  if (state.endedAt) fail('本场已结束');
  const index = state.entries.findIndex(e => e.id === entryId);
  if (index < 0) fail('未找到此付分记录');
  const entry = state.entries[index];
  const recipients = entry.items.map(item => item.to);
  const current = entry.undo;
  let undo;
  if (action === 'undo') {
    if (entry.from !== member.id) fail('只能撤销自己付出的积分');
    if (current) fail('此记录已申请过撤销');
    undo = { status:'pending', at:now, approvals:[] };
  } else if (action === 'cancel-undo') {
    if (entry.from !== member.id || current?.status !== 'pending') fail('没有可取消的撤销申请');
    undo = { ...current, status:'cancelled', resolvedAt:now };
  } else if (action === 'approve' || action === 'reject') {
    if (!recipients.includes(member.id) || current?.status !== 'pending') fail('仅收分玩家可处理此撤销');
    if (current.approvals.includes(member.id)) fail('你已同意撤销');
    if (action === 'reject') undo = { ...current, status:'rejected', by:member.id, resolvedAt:now };
    else {
      const approvals = [...current.approvals, member.id];
      undo = { ...current, approvals, ...(approvals.length === recipients.length && { status:'approved', resolvedAt:now }) };
    }
  } else fail('无效计分操作');
  const entries = [...state.entries]; entries[index] = { ...entry, undo };
  return { ...state, entries };
}

// A private, bounded per-room JSON snapshot. Write and fsync before publishing;
// temp and destination are in the same directory so rename is atomic.
export function scoreStore(directory, idle = SCORE_IDLE) {
  const path = code => join(directory, code + '.json');
  function save(room, score = room.score) {
    if (!directory) return;
    mkdirSync(directory, { recursive:true, mode:0o700 });
    const data = { format:1, savedAt:Date.now(), code:room.code, id:room.id, title:room.title, creator:room.creator,
      inviteOnly:room.inviteOnly, capacity:room.capacity, hostId:room.hostId, invite:room.invite ?? null,
      emptySince:room.emptySince, score, members:[...room.members.values()].map(m => ({ id:m.id,token:m.token,name:m.name,avatarId:m.avatarId,scoreRole:m.scoreRole })) };
    const tmp = path(room.code) + '.tmp';
    let fd;
    try {
      fd = openSync(tmp,'w',0o600); writeFileSync(fd, JSON.stringify(data)); fsyncSync(fd); closeSync(fd); fd = undefined;
      renameSync(tmp,path(room.code));
    } catch (err) {
      if (fd !== undefined) closeSync(fd);
      rmSync(tmp,{force:true});
      throw err;
    }
  }
  function remove(code) { if (directory) rmSync(path(code),{force:true}); }
  function load() {
    if (!directory) return [];
    mkdirSync(directory,{recursive:true,mode:0o700});
    const result = [];
    for (const file of readdirSync(directory)) {
      if (!file.endsWith('.json') || !validCode(file.slice(0,-5))) continue;
      try {
        const data = JSON.parse(readFileSync(join(directory,file),'utf8'));
        if (data.format !== 1 || data.code !== file.slice(0,-5) || !Array.isArray(data.members) || !Array.isArray(data.score?.entries) || !Number.isFinite(data.savedAt)) throw new Error('invalid snapshot');
        const emptySince = data.emptySince ?? data.savedAt;
        if (Date.now() - emptySince >= idle) { remove(data.code); continue; }
        result.push({ code:data.code,id:data.id,game:SCORE_ROOM_ID,title:data.title,creator:data.creator,inviteOnly:data.inviteOnly,capacity:data.capacity,hostId:data.hostId,invite:data.invite,
          emptySince,scoreSavedAt:data.savedAt,score:data.score,members:new Map(data.members.map(m=>[m.id,{...m,socketId:null,voice:false,disconnectedAt:Date.now()}])),seats:[],settings:{},match:null,messages:[],savedSeats:new Map(),scores:new Map() });
      } catch (err) { console.warn('计分房快照无法读取：' + file); }
    }
    return result.slice(0,500);
  }
  return { save, remove, load };
}
