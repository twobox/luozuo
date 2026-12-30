import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { MUSIC_ROOM_ID, VOICE_ROOM_ID, SCORE_ROOM_ID, isSocialRoom, chatVoiceById, defaultGame, gameById, normalizeCode, reactions, validCode } from '../shared/games.js';
import { createMusicRoom, musicView, syncMusic, stopMusic, musicAction, musicBrowse, musicLyrics, allowedCover, allowedStream } from './music-room.js';
import { SCORE_IDLE, SCORE_VIEWERS, isScorePlayer, makeScore, scoreView, nextScore, scoreStore } from './score-room.js';
import { musicReconnectGrace, musicListeningGrace } from '../shared/music.js';
import { botByGame, rulesByGame } from './games.js';
import { validAvatarId } from '../shared/avatars.js';
import { isV2Room, offlineHosted, scheduleDisconnectHosting, restoreDisconnectHosting, clearDisconnectTimer } from '../games/paodekuai-v2/roomPolicy.js';

const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const defaultReconnectWindow = 3 * 60_000;
const defaultEmptyRoomLifetime = 15 * 60_000;
const defaultInviteLifetime = 15 * 60_000;
const defaultSweepInterval = 5_000;
const roomCapacity = 16;
const voiceCapacity = 8;

function nickname(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || [...name].length > 16 || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name)) {
    throw new Error('请填写 1–16 个字符的昵称');
  }
  return name;
}

function makeSeats(game, settings = {}) {
  const rules = rulesByGame.get(game);
  const source = rules?.createSeats ? rules.createSeats(settings.players) : rules?.seats ?? [];
  return source.map(seat => ({ ...seat, playerId: null, ready: false }));
}

function defaultSettings(game) {
  const rules = rulesByGame.get(game);
  if (rules?.defaultSettings) return rules.defaultSettings();
  return game === 'guess-number' ? { players: 2, min: 1, max: 100 } : {};
}

function roomSettings(game, settings = {}) {
  const rules = rulesByGame.get(game);
  if (rules?.normalizeSettings) return rules.normalizeSettings(settings, defaultSettings(game));
  return { ...defaultSettings(game), ...settings };
}

export function installRooms(io, roomGrant, timings = {}, voiceEnv = {}, config, scoreDirectory) {
  const reconnectWindow = timings.reconnectWindow ?? defaultReconnectWindow;
  const emptyRoomLifetime = timings.emptyRoomLifetime ?? defaultEmptyRoomLifetime;
  const inviteLifetime = timings.inviteLifetime ?? defaultInviteLifetime;
  const sweepInterval = timings.sweepInterval ?? defaultSweepInterval;
  const fixedBotDelay = timings.botDelay;
  const scoreIdle = timings.scoreIdle ?? SCORE_IDLE;
  const store = scoreStore(scoreDirectory, scoreIdle);
  const rooms = new Map(store.load().map(room => [room.code, room]));
  function saveScore(room, score = room.score) {
    if (!room.score) return;
    try { store.save(room, score); room.scoreSavedAt = Date.now(); }
    catch { throw new Error('计分房保存失败，请稍后重试'); }
  }
  function backgroundSave(room) {
    try { saveScore(room); } catch { console.warn('计分房状态保存失败'); }
  }
  const scorePlayers = room => [...room.members.values()].filter(isScorePlayer);
  function migrateScoreHost(room, force = false) {
    const host = room.members.get(room.hostId);
    if (host?.socketId || (!force && host && Date.now() - (host.disconnectedAt ?? Date.now()) < reconnectWindow)) return;
    const next = scorePlayers(room).find(m => m.socketId);
    if (next) room.hostId = next.id;
  }
  const humanMembers = room => [...room.members.values()].filter(player => !player.bot);
  const occupiedSeats = room => room.seats.filter(seat => seat.playerId);
  const isSeatlessRoom = room => isSocialRoom(room.game);
  const capacityFor = room => room.capacity ?? roomCapacity;
  const voiceLimit = room => isSeatlessRoom(room) ? capacityFor(room) : voiceCapacity;
  const creationAttempts = new Map();
  let pendingCreationChecks = 0;

  async function authorizeCreate(socket, game, password) {
    if (!config) return;
    if (!config.publicPolicy(game).passwordRequired) return config.authorizeCreation(game, password);
    const key = socket.handshake.address;
    const now = Date.now();
    const previous = creationAttempts.get(key);
    const attempts = previous && now - previous.at < 60_000 ? previous : { at: now, count: 0 };
    if (attempts.count >= 8 || pendingCreationChecks >= 8) throw new Error('创建口令尝试过多，请稍后再试');
    attempts.count++;
    creationAttempts.set(key, attempts);
    pendingCreationChecks++;
    try { await config.authorizeCreation(game, password); } finally { pendingCreationChecks--; }
  }

  function clearMusicGrace(member) {
    clearTimeout(member.musicGraceTimer);
    member.musicGraceTimer = null;
    member.musicGraceUntil = 0;
  }

  function closeMedia(member, keep) {
    for (const stream of member.mediaStreams ?? []) if (!keep?.(stream)) {
      stream.abort();
      member.mediaStreams.delete(stream);
    }
  }

  function view(room, member) {
    const match = room.match;
    const rules = rulesByGame.get(room.game);
    const seat = room.seats.find(item => item.playerId === member.id) ?? room.seats[match?.players.indexOf(member.id)];
    const clock = match?.clock;
    return {
      code: room.code, title: room.title, game: room.game, settings: room.settings, hostId: room.hostId, seats: room.seats,
      scores: Object.fromEntries(room.scores),
      members: [...room.members.values()].map(({ id, name, socketId, voice, bot, botDifficultyName, avatarId, scoreRole }) => ({
        id, name, online: Boolean(socketId) || Boolean(bot), voice, bot: Boolean(bot), botDifficultyName,
        ...(room.score && { scoreRole }),
        ...(validAvatarId(avatarId) && !bot && { avatarId }),
        ...(isV2Room(room) && validAvatarId(avatarId) && !bot && { pdkAvatar: avatarId }),
      })),
      selfId: member.id, messages: room.messages,
      ...(room.score && { score: scoreView(room) }),
      ...(room.music && { music: musicView(room.music), musicAccess: member.musicAccess }),
      match: match && {
        players: match.players,
        result: match.result,
        state: rules.view ? rules.view(match.state, seat?.id, match.result) : match.state,
        paused: !match.result && !canRunMatch(room),
        ...(isV2Room(room) && { disconnectManagedSeats: match.disconnectManagedSeats ?? {} }),
        ...(rules.supportsHosting && { managedSeats: match.managedSeats ?? {} }),
        ...(clock && { clock: { id: clock.id, remaining: clockRemaining(clock) } }),
      },
    };
  }

  function publish(room) {
    syncClock(room);
    syncMusic(room, publish, config?.music);
    if (room.music) for (const member of room.members.values()) closeMedia(member, stream => stream.kind !== 'stream' || allowedStream(room.music, stream.id));
    for (const member of room.members.values()) {
      if (member.socketId) io.to(member.socketId).emit('room:update', view(room, member));
    }
    scheduleBot(room);
  }

  function addMessage(room, message) {
    room.messages.push({ id: randomUUID(), at: Date.now(), ...message });
    if (room.messages.length > 80) room.messages.shift();
  }

  function allSeatedOnline(room) {
    const occupied = occupiedSeats(room);
    return occupied.length > 0 && occupied.every(seat => {
      const member = room.members.get(seat.playerId);
      return member?.bot || member?.socketId;
    });
  }

  // Seating/start requirements remain unchanged for every game. Only V2 can
  // keep an active match running when an offline seat is server-hosted.
  function canRunMatch(room) {
    if (!isV2Room(room)) return allSeatedOnline(room);
    const occupied = occupiedSeats(room);
    return occupied.length > 0 && occupied.every(seat => {
      const member = room.members.get(seat.playerId);
      return member && (member.bot || member.socketId || offlineHosted(room, seat));
    });
  }

  function canStart(room) {
    const minimum = rulesByGame.get(room.game)?.minPlayers ?? room.seats.length;
    return occupiedSeats(room).length >= minimum && allSeatedOnline(room);
  }

  const active = room => room.match && !room.match.result;

  function automatedSeat(room) {
    if (!active(room)) return null;
    const rules = rulesByGame.get(room.game);
    const specialSeat = rules?.botSeat?.(room.match.state, room) ?? rules?.managedSeat?.(room.match.state, room);
    if (specialSeat) return specialSeat;
    if (room.match.state.turn) return room.seats.find(item => item.id === room.match.state.turn) ?? null;
    return room.seats.find(item => room.members.get(item.playerId)?.bot && room.match.state.lastSeat !== item.id) ?? null;
  }

  function isAutomatedSeat(room, seat) {
    if (!seat) return false;
    const rules = rulesByGame.get(room.game);
    const specialSeat = rules?.botSeat?.(room.match.state, room)
      ?? rules?.managedSeat?.(room.match.state, room);
    return specialSeat?.id === seat.id || Boolean(room.members.get(seat.playerId)?.bot);
  }

  function clockRemaining(clock) {
    return clock.deadline === null ? clock.remaining : Math.max(0, clock.deadline - Date.now());
  }

  function stopClock(match) {
    if (!match?.clock) return;
    clearTimeout(match.clock.timer);
    match.clock = null;
  }

  function stopBot(room) {
    if (!room.botTimer) return;
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }

  function clearBots(room) {
    stopBot(room);
    for (const member of [...room.members.values()]) {
      if (!member.bot) continue;
      const seat = room.seats.find(item => item.playerId === member.id);
      if (seat) seat.playerId = null;
      room.members.delete(member.id);
    }
  }

  function destroyRoom(room) {
    stopClock(room.match);
    stopBot(room);
    stopMusic(room.music);
    for (const member of room.members.values()) { clearMusicGrace(member); closeMedia(member); }
    room.scores.clear();
    for (const member of room.members.values()) clearDisconnectTimer(member);
    if (room.score) { try { store.remove(room.code); } catch { console.warn('计分房清理失败'); } }
    rooms.delete(room.code);
  }

  function scheduleBot(room) {
    if (!active(room) || !canRunMatch(room)) {
      stopBot(room);
      return;
    }
    if (room.game === 'guess-number' && !room.match.state.lastSeat) {
      stopBot(room);
      return;
    }
    const rules = rulesByGame.get(room.game);
    const seat = automatedSeat(room);
    const member = seat && room.members.get(seat.playerId);
    const botRules = botByGame.get(room.game);
    const offer = room.match.state.offer;
    if (offer && room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    if (room.botThinking) return;
    const responder = offer && room.seats.find(item => item.id !== offer.from && item.playerId !== offer.from &&
      !offer.accepted?.includes(item.id) && room.members.get(item.playerId)?.bot);
    if (offer && responder?.playerId) {
      room.botTimer = setTimeout(() => {
        room.botTimer = null;
        if (!active(room) || !canRunMatch(room) || room.match.state.offer !== offer) return;
        const rules = rulesByGame.get(room.game);
        const playerView = rules.view ? rules.view(room.match.state, responder.id, room.match.result) : room.match.state;
        const action = botRules.chooseBotAction({
          game: room.game,
          seat: responder.id,
          difficulty: room.members.get(responder.playerId).botDifficulty,
          view: playerView,
        });
        action.turnId = room.match.clock?.id;
        advanceMatch(room, rules.play(room.match.state, responder.id, action));
      }, 650);
      room.botTimer.unref();
      return;
    }
    if (room.botTimer) return;
    if ((!member?.bot && !rules?.supportsHosting) || !botRules || !isAutomatedSeat(room, seat)) return;
    const botWait = fixedBotDelay ?? rulesByGame.get(room.game)?.botDelay?.(room.match.state, seat.id) ?? 500;
    const expectedMatch = room.match;
    const v2AtDispatch = isV2Room(room);
    const expectedVersion = expectedMatch.state.version;
    const expectedClock = expectedMatch.clock?.id;
    room.botTimer = setTimeout(async () => {
      room.botTimer = null;
      const stillExpected = () => {
        const currentRules = rulesByGame.get(room.game);
        if (!active(room) || !isAutomatedSeat(room, seat)) return false;
        if (v2AtDispatch && (room.match !== expectedMatch || room.match.state.version !== expectedVersion || room.match.clock?.id !== expectedClock)) return false;
        const currentSeat = currentRules?.botSeat?.(room.match.state, room)
          ?? currentRules?.managedSeat?.(room.match.state, room);
        if (currentRules?.botSeat) return currentSeat?.id === seat.id;
        if (currentRules?.managedSeat) return room.match.state.turn === seat.id;
        return room.match.state.turn === seat.id || room.match.state.lastSeat !== seat.id;
      };
      if (!active(room) || !canRunMatch(room) || room.match.state.offer || !stillExpected()) {
        if (isV2Room(room)) scheduleBot(room);
        return;
      }
      room.botThinking = true;
      let action;
      try {
        const currentRules = rulesByGame.get(room.game);
        const playerView = currentRules.view ? currentRules.view(room.match.state, seat.id, room.match.result) : room.match.state;
        action = await botRules.chooseBotAction({
          game: room.game, seat: seat.id, difficulty: member?.botDifficulty ?? 'standard', view: playerView,
        });
      } finally {
        room.botThinking = false;
      }
      if (!action) { if (isV2Room(room)) scheduleBot(room); return; }
      action.turnId = room.match.clock?.id;
      if (active(room) && canRunMatch(room) && !room.match.state.offer && stillExpected()) {
        advanceMatch(room, rulesByGame.get(room.game).play(room.match.state, seat.id, action));
      } else if (isV2Room(room)) scheduleBot(room);
    }, botWait);
    room.botTimer.unref();
  }

  function advanceMatch(room, { state, result, keepClock }) {
    if (!keepClock) stopClock(room.match);
    room.match.state = state;
    if (result) finish(room, result);
    publish(room);
  }

  function syncClock(room) {
    const rules = rulesByGame.get(room.game);
    if (!active(room) || !rules.turnLimit) return;
    const match = room.match;
    const clock = match.clock ??= { id: randomUUID(), remaining: rules.turnLimit(match.state), deadline: null };
    if (!canRunMatch(room)) {
      clock.remaining = clockRemaining(clock);
      clock.deadline = null;
      clearTimeout(clock.timer);
      return;
    }
    if (clock.deadline !== null) return;
    clock.deadline = Date.now() + clock.remaining;
    clock.timer = setTimeout(() => {
      if (active(room) && room.match === match && match.clock === clock && canRunMatch(room)) {
        advanceMatch(room, rules.onTimeout(match.state));
      }
    }, clock.remaining);
    clock.timer.unref();
  }

  function startMatch(room) {
    const rules = rulesByGame.get(room.game);
    if (!rules) throw new Error('这个游戏还在筹备中');
    if (active(room)) throw new Error('对局正在进行');
    if (!canStart(room)) throw new Error('等玩家入座并上线后再开局');
    const currentPlayers = room.seats.map(seat => seat.playerId);
    const players = rules.rematchPlayers?.(room.match?.players, currentPlayers) ?? currentPlayers;
    const stateOptions = rules.stateOptions
      ? rules.stateOptions(room)
      : room.game === 'guess-number' ? {
        seatIds: room.seats.map(seat => seat.id), min: room.settings.min, max: room.settings.max,
      } : undefined;
    let state = rules.createState(stateOptions);
    if (rules.setup) state = rules.setup(state, room.seats.filter(seat => seat.playerId).map(seat => seat.id));
    room.match = { state, result: null, players };
    if (rules.supportsHosting) room.match.managedSeats = {};
    room.seats.forEach((seat, index) => {
      seat.playerId = players[index];
      seat.ready = Boolean(room.members.get(seat.playerId)?.bot);
    });
    publish(room);
  }

  function finish(room, result) {
    stopClock(room.match);
    if (isV2Room(room)) for (const member of room.members.values()) clearDisconnectTimer(member);
    const player = room.members.get(room.seats.find(seat => seat.id === result.winner)?.playerId);
    if (result.scores) {
      room.seats.forEach((seat, index) => {
        const playerId = room.match?.players?.[index] ?? seat.playerId;
        const delta = result.scores[seat.id];
        if (playerId && typeof delta === 'number') {
          room.scores.set(playerId, (room.scores.get(playerId) ?? 0) + delta);
        }
      });
    }
    for (const seat of room.seats) {
      seat.ready = Boolean(room.members.get(seat.playerId)?.bot);
    }
    room.match.result = { ...result, winnerId: player?.id, winnerName: player?.name };
  }

  function forfeitMatch(room, seat, member, cause) {
    const result = rulesByGame.get(room.game).forfeit(room.match.state, seat.id);
    finish(room, {
      ...result,
      forfeit: { cause, playerId: member.id, playerName: member.name },
    });
  }

  function removeMember(room, member, cause) {
    clearMusicGrace(member);
    closeMedia(member);
    clearDisconnectTimer(member);
    if (room.score) {
      member.socketId = null;
      member.voice = false;
      member.disconnectedAt = Date.now();
      if (!isScorePlayer(member)) room.members.delete(member.id);
      if (room.hostId === member.id) migrateScoreHost(room, true);
      if (!humanMembers(room).some(m => m.socketId)) room.emptySince ??= Date.now();
      backgroundSave(room);
      publish(room);
      return;
    }
    const seat = room.seats.find(item => item.playerId === member.id);
    if (seat) {
      if (active(room)) forfeitMatch(room, seat, member, cause);
      seat.playerId = null;
      seat.ready = false;
    }
    room.members.delete(member.id);
    if (member.bot) stopBot(room);
    const humans = humanMembers(room);
    if (humans.length === 0) {
      clearBots(room);
      stopClock(room.match);
      room.emptySince ??= Date.now();
      room.hostId = null;
      room.match = null;
      room.messages = [];
      room.savedSeats.clear();
      room.scores.clear();
      syncMusic(room, publish, config?.music);
      return;
    }
    if (!humans.some(player => player.socketId)) room.emptySince ??= Date.now();
    if (room.hostId === member.id) {
      room.hostId = (humans.find(player => player.socketId) ?? humans[0]).id;
    }
    addMessage(room, { kind: 'system', text: member.name + ' 离开了房间' });
    publish(room);
  }

  function associate(socket, room, member) {
    if (room.score) {
      const original = { socketId:member.socketId, disconnectedAt:member.disconnectedAt, voice:member.voice };
      const oldHost=room.hostId, oldEmpty=room.emptySince;
      member.socketId=socket.id; member.disconnectedAt=null; member.voice=false; room.emptySince=null;
      migrateScoreHost(room, oldEmpty!==null);
      try { saveScore(room); }
      catch (error) { Object.assign(member,original); room.hostId=oldHost; room.emptySince=oldEmpty; throw error; }
      if (original.socketId && original.socketId!==socket.id) {
        const previous=io.sockets.sockets.get(original.socketId);
        if (previous) { previous.data.membership=null; previous.emit('room:replaced'); }
      }
      socket.data.membership={code:room.code,id:member.id};
      publish(room);
      return {room:view(room,member),token:member.token};
    }
    if (member.socketId && member.socketId !== socket.id) {
      const previous = io.sockets.sockets.get(member.socketId);
      if (previous) {
        previous.data.membership = null;
        previous.emit('room:replaced');
      }
      member.voice = false;
    }
    socket.data.membership = { code: room.code, id: member.id };
    member.socketId = socket.id;
    if (room.music) {
      const resuming = member.musicGraceUntil > Date.now() && member.musicSubject === socket.data.accessSession.subject;
      if (!resuming) {
        closeMedia(member);
        member.musicAccess = randomUUID();
        member.musicListening = false;
      }
      clearMusicGrace(member);
      member.musicSubject = socket.data.accessSession.subject;
      member.musicSessionExpiresAt = socket.data.accessSession.expiresAt;
    }
    member.disconnectedAt = null;
    if (restoreDisconnectHosting(room, member)) stopBot(room);
    room.emptySince = null;
    publish(room);
    return { room: view(room, member), token: member.token };
  }

  function addMember(socket, room, name, observe, avatarId) {
    if (room.score) {
      if (!observe && room.score.endedAt) throw new Error('本场已结束，请等待房主开始新场次，或选择仅展示');
      if (observe ? room.members.size - scorePlayers(room).length >= SCORE_VIEWERS : scorePlayers(room).length >= capacityFor(room)) throw new Error(observe ? '展示设备已达上限' : '计分玩家已达上限');
    } else if (room.members.size >= capacityFor(room)) throw new Error('房间已满');
    const wasEmpty = humanMembers(room).length === 0;
    const member = {
      id: randomUUID(), token: randomUUID(), name: nickname(name),
      socketId: null, disconnectedAt: null, voice: false,
      ...(room.score && { scoreRole: observe ? 'viewer' : 'player' }),
      ...(validAvatarId(avatarId) && { avatarId }),
    };
    room.members.set(member.id, member);
    if (wasEmpty) {
      room.title = member.name + '的房间';
      room.hostId = member.id;
    } else {
      room.hostId ??= member.id;
    }
    const seat = !observe && !active(room) && room.seats.find(item => !item.playerId);
    if (seat) {
      seat.playerId = member.id;
      seat.ready = false;
    }
    addMessage(room, { kind: 'system', text: member.name + ' 加入了房间' });
    try { return associate(socket, room, member); }
    catch (error) {
      if (room.score) { room.members.delete(member.id); socket.data.membership = null; }
      throw error;
    }
  }

  function addBot(room, member, difficulty, seatId) {
    const botRules = botByGame.get(room.game);
    if (!botRules) throw new Error('这个游戏暂不支持机器人');
    const seat = seatId === null || seatId === undefined
      ? room.seats.find(item => !item.playerId)
      : room.seats.find(item => item.id === seatId);
    if (!seat) throw new Error('没有空座位');
    if (seat.playerId) throw new Error('这个座位暂不可用');
    const bot = botRules.createBot(room.game, difficulty);
    room.members.set(bot.id, bot);
    seat.playerId = bot.id;
    seat.ready = true;
    const gameName = gameById.get(room.game)?.name ?? room.game;
    addMessage(room, { kind: 'system', text: `${member.name} 在${seat.label}添加了机器人「${bot.name}」（${gameName} · ${bot.botDifficultyName}）` });
    if (rulesByGame.get(room.game)?.requireReady && !active(room) && allSeatedOnline(room) && room.seats.every(item => item.ready)) {
      startMatch(room);
      return;
    }
    publish(room);
  }

  function removeBot(room, member, botId) {
    const bot = room.members.get(botId);
    if (!bot?.bot) throw new Error('未找到机器人');
    const seat = room.seats.find(item => item.playerId === bot.id);
    if (seat) {
      seat.playerId = null;
      seat.ready = false;
    }
    room.members.delete(bot.id);
    stopBot(room);
    const gameName = gameById.get(room.game)?.name ?? room.game;
    addMessage(room, { kind: 'system', text: `${member.name} 移除了${seat ? seat.label + '的' : ''}机器人「${bot.name}」（${gameName} · ${bot.botDifficultyName}）` });
    publish(room);
  }

  function roomFrom(code) {
    const normalized = normalizeCode(code);
    if (!validCode(normalized)) throw new Error('请输入 6 位房间号');
    const room = rooms.get(normalized);
    if (!room || !keepRoom(room, Date.now())) throw new Error('房间不存在或已关闭');
    return room;
  }

  function keepRoom(room, now) {
    if (room.emptySince !== null && now - room.emptySince >= (room.score ? scoreIdle : emptyRoomLifetime)) {
      destroyRoom(room);
      return false;
    }
    if (room.score) {
      const previous = room.hostId;
      migrateScoreHost(room);
      let changed = previous !== room.hostId;
      for (const member of room.members.values()) {
        if (!isScorePlayer(member) && member.disconnectedAt !== null && now - member.disconnectedAt >= reconnectWindow) {
          room.members.delete(member.id); changed = true;
        }
      }
      if (changed) { backgroundSave(room); publish(room); }
      else if (room.emptySince === null && now - (room.scoreSavedAt ?? 0) >= 5*60_000 && now - (room.scoreSaveAttempt ?? 0) >= 60_000) {
        room.scoreSaveAttempt=now; backgroundSave(room);
      }
      return true;
    }
    for (const member of [...room.members.values()]) {
      if (member.disconnectedAt !== null && now - member.disconnectedAt >= reconnectWindow) {
        removeMember(room, member, 'timedOut');
      }
    }
    return rooms.has(room.code);
  }

  function listRooms(game) {
    const now = Date.now();
    const list = [];
    for (const room of rooms.values()) {
      if (room.game !== game || room.inviteOnly || !keepRoom(room, now)) continue;
      const humans = humanMembers(room);
      if (room.score) {
        const players = scorePlayers(room), online = players.filter(m => m.socketId).length;
        const spectators = humans.filter(m => !isScorePlayer(m) && m.socketId).length;
        if (!online && !spectators) continue;
        list.push({ code:room.code,title:room.title,seats:capacityFor(room),occupied:players.length,online,reconnecting:players.length-online,spectators,empty:false,playing:false,full:players.length>=capacityFor(room),voice:true,scoreRoom:true });
        continue;
      }
      const voiceRoom = isSeatlessRoom(room);
      if (humans.length === 0) continue;
      const seated = room.seats.filter(seat => seat.playerId);
      const seatedIds = new Set(seated.map(seat => seat.playerId));
      const onlineSeated = seated.filter(seat => {
        const member = room.members.get(seat.playerId);
        return member?.bot || member?.socketId;
      }).length;
      const onlineHumans = humans.filter(member => member.socketId).length;
      const reconnecting = voiceRoom
        ? humans.length - onlineHumans
        : seated.length - onlineSeated;
      if (onlineHumans === 0 && reconnecting === 0) continue;
      const spectators = voiceRoom
        ? 0
        : humans.filter(member => member.socketId && !seatedIds.has(member.id)).length;
      const empty = onlineHumans === 0;
      const playing = Boolean(active(room));
      const full = room.members.size >= capacityFor(room);
      const capacity = voiceRoom ? capacityFor(room) : room.seats.length;
      const occupied = voiceRoom ? humans.length : seated.length;
      // Public directory summaries deliberately contain no member IDs, tokens,
      // voice credentials, track IDs, media URLs, or private room information.
      const seatStates = room.seats.map(seat => {
        if (!seat.playerId) return 'empty';
        const member = room.members.get(seat.playerId);
        return member?.bot ? 'bot' : member?.socketId ? 'human' : 'reconnecting';
      });
      list.push({
        code: room.code, title: room.title, seats: capacity, occupied,
        online: onlineHumans, reconnecting, spectators, empty, playing, full, voice: voiceRoom,
        ...(voiceRoom
          ? { voiceOnline: humans.filter(member => member.socketId && member.voice).length }
          : { seatStates, paused: playing && !canRunMatch(room) }),
        ...(room.music && { music: room.music.current ? {
          title: room.music.current.title, artist: room.music.current.artist, paused: room.music.paused,
        } : null }),
      });
    }
    const rank = room => room.empty ? 2 : room.playing || room.full || room.occupied === room.seats ? 1 : 0;
    return list.sort((a, b) => rank(a) - rank(b) || b.occupied - a.occupied);
  }

  function membership(socket) {
    const current = socket.data.membership;
    const room = rooms.get(current?.code);
    const member = room?.members.get(current?.id);
    if (!member || member.socketId !== socket.id) throw new Error('请先加入房间');
    return { room, member };
  }

  function requireHost(room, member) {
    if (room.hostId !== member.id) throw new Error('只有房主可以执行此操作');
  }

  io.on('connection', socket => {
    const access = socket.data.accessSession;
    let windowStart = Date.now();
    let requestCount = 0;
    function listen(event, handler) {
      socket.on(event, (payload, reply) => {
        if (typeof reply !== 'function') return;
        const now = Date.now();
        if (now - windowStart >= 10_000) {
          windowStart = now;
          requestCount = 0;
        }
        if (++requestCount > 120) return reply({ error: '操作太快，请稍后再试' });
        try {
          Promise.resolve(handler(payload ?? {}))
            .then(result => reply({ ok: true, ...(result ?? {}) }))
            .catch(error => reply({ error: error.message }));
        } catch (error) {
          reply({ error: error.message });
        }
      });
    }

    function inRoom(event, handler) {
      listen(event, payload => {
        const { room, member } = membership(socket);
        return handler(room, member, payload);
      });
    }

    listen('room:list', ({ game }) => {
      if (access.room) throw new Error('请验证访问口令后查看房间列表');
      return { rooms: listRooms(game), policy: config?.publicPolicy(game) };
    });

    listen('room:policies', () => {
      if (access.room) throw new Error('请验证访问口令后查看房间设置');
      return { policies: config?.publicView().rooms ?? {} };
    });

    listen('room:check', ({ code }) => {
      const normalized = normalizeCode(code);
      if (!validCode(normalized)) return { exists: false };
      if (access.room && normalized !== access.room) return { exists: false };
      const room = rooms.get(normalized);
      if (!room || !keepRoom(room, Date.now())) return { exists: false };
      if (access.room && access.roomId !== room.id) return { exists: false };
      if (room.inviteOnly && !access.room && access.subject !== room.creator && !roomGrant(socket.request, room.code)) {
        return { exists: false };
      }
      const humans = humanMembers(room);
      return {
        exists: true,
        room: {
          code: room.code,
          title: room.title,
          game: room.game,
          empty: room.score ? !humans.some(m => m.socketId) : humans.length === 0,
          online: humans.filter(member => member.socketId).length,
        },
      };
    });

    listen('room:create', async ({ name, game = defaultGame.id, inviteOnly, creationPassword, avatarId, ...rest }) => {
      if (access.room) throw new Error('请验证访问口令后创建房间');
      if (socket.data.membership) throw new Error('请先退出当前房间');
      const voiceRoom = isSocialRoom(game);
      if (!voiceRoom && !rulesByGame.has(game)) throw new Error('这个游戏还在筹备中');
      const validName = nickname(name);
      if (socket.data.creating) throw new Error('正在创建房间，请稍候');
      socket.data.creating = true;
      try { await authorizeCreate(socket, game, creationPassword); } finally { socket.data.creating = false; }
      if (!socket.connected || socket.data.membership) throw new Error('请先退出当前房间');
      if (rooms.size >= 500) throw new Error('房间数量已达上限，请稍后再试');
      let code;
      do {
        code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
      } while (rooms.has(code));
      const rules = rulesByGame.get(game);
      const settings = voiceRoom ? {}
        : rules.normalizeSettings
        ? rules.normalizeSettings(rest, defaultSettings(game))
        : game === 'guess-number' ? {
          players: Math.max(2, Math.min(8, Number(rest.players) || 2)),
          min: Math.max(1, Math.min(999_999, Number(rest.min) || 1)),
          max: Math.max(2, Math.min(1_000_000, Number(rest.max) || 100)),
        } : defaultSettings(game);
      if (game === 'guess-number' && settings.max <= settings.min) throw new Error('最大值必须大于最小值');
      const room = {
        code, game, title: validName + '的房间', id: randomBytes(24).toString('base64url'),
        inviteOnly: (game === MUSIC_ROOM_ID || game === SCORE_ROOM_ID) ? inviteOnly !== false : inviteOnly === true, capacity: config?.publicPolicy(game).capacity ?? roomCapacity, creator: access.subject, hostId: null, members: new Map(),
        seats: voiceRoom ? [] : makeSeats(game, settings),
        settings, ...(game === MUSIC_ROOM_ID && { music: createMusicRoom() }), ...(game === SCORE_ROOM_ID && { score: makeScore() }), match: null, messages: [], emptySince: null, savedSeats: new Map(), scores: new Map(),
      };
      rooms.set(code, room);
      try { return addMember(socket, room, validName, false, avatarId); }
      catch (error) { if (room.score) rooms.delete(code); throw error; }
    });

    listen('room:join', ({ code, name, observe, token, avatarId }) => {
      if (access.room && normalizeCode(code) !== access.room) throw new Error('该邀请仅适用于原房间');
      const room = roomFrom(code);
      if (access.room && access.roomId !== room.id) throw new Error('邀请链接已失效');
      const current = socket.data.membership;
      if (current && current.code !== room.code) throw new Error('请先退出当前房间');
      const existing = room.members.get(current?.id) ||
        (typeof token === 'string' && [...room.members.values()].find(member => member.token === token));
      if (existing) {
        // An omitted field preserves the profile for older/reconnecting clients.
        if (avatarId === null) delete existing.avatarId;
        else if (validAvatarId(avatarId)) existing.avatarId = avatarId;
        return associate(socket, room, existing);
      }
      if (token) throw new Error('座位保留时间已结束，请重新加入');
      if (room.inviteOnly && !access.room && access.subject !== room.creator && !roomGrant(socket.request, room.code)) {
        throw new Error('这是仅邀请房间，请使用好友发送的邀请链接');
      }
      return addMember(socket, room, name, observe === true, avatarId);
    });

    // Only a validated preset for the current member is public; local sound/theme never travel.
    inRoom('room:profile', (room, member, { avatarId }) => {
      if (avatarId !== null && !validAvatarId(avatarId)) throw new Error('请选择内置头像或恢复默认');
      if (member.avatarId !== avatarId) {
        if (avatarId === null) delete member.avatarId;
        else member.avatarId = avatarId;
        if (room.score) saveScore(room);
        publish(room);
      }
    });
    // Legacy V2 clients remain supported. The canonical field survives game switches.
    inRoom('pdk-v2:avatar', (room, member, { avatar }) => {
      if (!isV2Room(room) || !validAvatarId(avatar)) throw new Error('请选择跑得快 V2 内置头像');
      if (member.avatarId !== avatar) { member.avatarId = avatar; publish(room); }
    });

    inRoom('room:invite', room => {
      const now = Date.now();
      if (!room.invite || room.invite.expiresAt <= now) {
        room.invite = { token: randomBytes(24).toString('base64url'), expiresAt: now + inviteLifetime };
        if (room.score) saveScore(room);
      }
      return { invite: room.invite };
    });

    inRoom('room:leave', (room, member) => {
      socket.data.membership = null;
      removeMember(room, member, 'left');
    });

    inRoom('room:game', (room, member, { game }) => {
      requireHost(room, member);
      if (!gameById.has(game)) throw new Error('未找到这个游戏');
      if (game === VOICE_ROOM_ID || room.game === VOICE_ROOM_ID) throw new Error('语音房不能切换游戏');
      if (game === SCORE_ROOM_ID || room.game === SCORE_ROOM_ID) throw new Error('计分房是独立功能房，请从大厅创建');
      if (isSocialRoom(game) || isSeatlessRoom(room)) throw new Error('音乐房不能切换游戏');
      if (config && game !== room.game && (!config.publicPolicy(game).enabled || config.publicPolicy(game).passwordRequired)) throw new Error('此类房间已关闭或需要创建口令，请在大厅创建');
      if (active(room)) throw new Error('这局结束后才能切换游戏');
      if (game === room.game) return;
      if ([...room.members.values()].some(player => player.bot) && !botByGame.has(game)) {
        throw new Error('请先移除机器人，再切换到其他游戏');
      }
      const seated = room.seats.map(seat => seat.playerId).filter(Boolean);
      if (room.seats.length) room.savedSeats.set(room.game, room.seats);
      room.game = game;
      room.match = null;
      room.settings = roomSettings(game, room.settings);
      room.seats = makeSeats(game, room.settings);
      const previousSeats = room.savedSeats.get(game);
      if (previousSeats) {
        for (const seat of room.seats) {
          const playerId = previousSeats.find(previous => previous.id === seat.id)?.playerId;
          if (room.members.has(playerId)) seat.playerId = playerId;
        }
      } else {
        const candidates = [...new Set([...seated, room.hostId])];
        room.seats.forEach((seat, index) => { seat.playerId = candidates[index] ?? null; });
      }
      addMessage(room, { kind: 'system', text: '房主选择了' + gameById.get(game).name });
      publish(room);
    });

    inRoom('score:action', (room, member, payload) => {
      const next = nextScore(room, member, payload);
      if (next !== room.score) {
        saveScore(room, next);
        room.score = next;
        publish(room);
      }
      return { score: scoreView(room) };
    });

    inRoom('music:browse', (room, member, payload) => musicBrowse(room, member, payload, config.music, () => member.socketId === socket.id && room.members.get(member.id) === member));
    inRoom('music:action', (room, member, payload) => musicAction(room, member, payload, config.music, () => member.socketId === socket.id && room.members.get(member.id) === member, publish));
    inRoom('music:lyrics', (room, member, payload) => musicLyrics(room, member, payload, config.music, () => member.socketId === socket.id && room.members.get(member.id) === member));
    inRoom('music:listen', (room, member, { listening }) => {
      if (!room.music || typeof listening !== 'boolean') throw new Error('无效收听状态');
      member.musicListening = listening;
      return { listening };
    });
    inRoom('music:clock', room => {
      if (!room.music) throw new Error('请先进入音乐房');
      return { serverNow: Date.now() };
    });

    inRoom('room:seat', (room, member, { seatId }) => {
      if (active(room)) throw new Error('这局结束后才能换座');
      const seat = room.seats.find(item => item.id === seatId);
      const current = room.seats.find(item => item.playerId === member.id);
      if (seatId !== null && (!seat || (seat.playerId && seat.playerId !== member.id))) {
        throw new Error('这个座位暂不可用');
      }
      if (current) {
        current.playerId = null;
        current.ready = false;
      }
      if (seat) {
        seat.playerId = member.id;
        seat.ready = false;
      }
      publish(room);
    });

    inRoom('room:ready', (room, member, { ready } = {}) => {
      if (active(room)) throw new Error('对局正在进行中');
      const seat = room.seats.find(item => item.playerId === member.id);
      if (!seat) throw new Error('请先入座再准备');
      seat.ready = typeof ready === 'boolean' ? ready : !seat.ready;
      if (rulesByGame.get(room.game)?.requireReady && allSeatedOnline(room) && room.seats.every(item => item.ready)) {
        startMatch(room);
        return;
      }
      publish(room);
    });

    inRoom('room:settings', (room, member, payload) => {
      requireHost(room, member);
      if (active(room)) throw new Error('这局结束后才能修改房间设置');
      const rules = rulesByGame.get(room.game);
      if (!rules?.normalizeSettings && room.game !== 'guess-number') throw new Error('当前游戏没有可调整的设置');
      const settings = rules?.normalizeSettings
        ? rules.normalizeSettings(payload, room.settings)
        : {
          players: Math.max(2, Math.min(8, Number(payload.players) || room.settings.players)),
          min: Math.max(1, Math.min(999_999, Number(payload.min) || room.settings.min)),
          max: Math.max(2, Math.min(1_000_000, Number(payload.max) || room.settings.max)),
        };
      if (room.game === 'guess-number' && settings.max <= settings.min) throw new Error('最大值必须大于最小值');
      const occupied = room.seats.slice(settings.players).filter(seat => seat.playerId);
      if (occupied.length) throw new Error('请先移除超出人数的玩家或机器人');
      const previous = new Map(room.seats.map(seat => [seat.id, seat.playerId]));
      if (room.match?.result && rules?.resetFinishedMatchOnSettings?.(room.settings, settings)) {
        stopBot(room);
        room.match = null;
      }
      room.settings = settings;
      room.seats = makeSeats(room.game, settings);
      for (const seat of room.seats) seat.playerId = previous.get(seat.id) ?? null;
      publish(room);
    });

    inRoom('room:bot', (room, member, { action = 'add', botId, difficulty, seatId }) => {
      requireHost(room, member);
      if (active(room)) throw new Error('这局结束后才能管理机器人');
      if (action === 'remove') return removeBot(room, member, botId);
      if (!botByGame.has(room.game)) throw new Error('当前游戏暂不支持机器人');
      return addBot(room, member, difficulty, seatId);
    });

    inRoom('match:start', (room, member) => {
      requireHost(room, member);
      const rules = rulesByGame.get(room.game);
      if (rules?.requireReady) {
        const hostSeat = room.seats.find(seat => seat.playerId === member.id);
        if (hostSeat) hostSeat.ready = true;
        if (!room.seats.every(seat => seat.ready)) {
          throw new Error('请等待所有入座玩家点击准备');
        }
      }
      startMatch(room);
    });

    inRoom('match:play', (room, member, action) => {
      if (!active(room)) throw new Error('当前没有进行中的对局');
      const seat = room.seats.find(item => item.playerId === member.id);
      if (!seat) throw new Error('观战时不能参与对局操作');
      if (!canRunMatch(room)) throw new Error('正在等待玩家重连');
      if (isV2Room(room) && room.match.managedSeats?.[seat.id]) throw new Error('请先取消托管');
      const rules = rulesByGame.get(room.game);
      const clock = room.match.clock;
      if (clock) {
        if (action.turnId !== clock.id) throw new Error('当前回合已更新，请重新操作');
        if (!clockRemaining(clock)) {
          advanceMatch(room, rules.onTimeout(room.match.state));
          throw new Error('本回合时间已到');
        }
      }
      advanceMatch(room, rules.play(room.match.state, seat.id, action));
    });

    inRoom('match:manage', (room, member, { enabled } = {}) => {
      const rules = rulesByGame.get(room.game);
      if (!active(room) || !rules?.supportsHosting) throw new Error('当前游戏不支持托管');
      const seat = room.seats.find(item => item.playerId === member.id);
      if (!seat) throw new Error('观战时不能使用托管');
      room.match.managedSeats ??= {};
      const next = typeof enabled === 'boolean' ? enabled : !room.match.managedSeats[seat.id];
      if (next) room.match.managedSeats[seat.id] = true;
      else delete room.match.managedSeats[seat.id];
      if (isV2Room(room)) {
        if (room.match.disconnectManagedSeats) delete room.match.disconnectManagedSeats[seat.id];
        if (!next && room.match.state.turn === seat.id) stopBot(room);
      }
      publish(room);
    });

    inRoom('match:forfeit', (room, member) => {
      const seat = room.seats.find(item => item.playerId === member.id);
      if (!active(room) || !seat) throw new Error('当前不能认输');
      const rules = rulesByGame.get(room.game);
      if (rules?.requestForfeit) {
        const outcome = rules.requestForfeit(room.match.state, seat.id, room);
        if (outcome) {
          advanceMatch(room, outcome);
          return;
        }
      }
      forfeitMatch(room, seat, member, 'resigned');
      publish(room);
    });

    inRoom('chat:send', (room, member, { text, reaction, voice }) => {
      if (room.score && !isScorePlayer(member)) throw new Error('展示设备仅可查看积分');
      const now = Date.now();
      if (voice !== undefined) {
        if (now - (member.lastVoiceChat ?? 0) < 3_000) throw new Error('语音发送太快，请 3 秒后再试');
        const item = chatVoiceById.get(voice);
        if (!item) throw new Error('请从面板选择语音');
        member.lastVoiceChat = now;
        member.lastChat = now;
        addMessage(room, {
          kind: 'voice', from: member.id, name: member.name, voice: item.id, src: item.src, text: item.text,
        });
        publish(room);
        return;
      }
      if (now - (member.lastChat ?? 0) < 450) throw new Error('发送太快，请稍等');
      if (reaction !== undefined) {
        if (!reactions.includes(reaction)) throw new Error('请从面板选择表情');
        text = reaction;
      } else {
        text = typeof text === 'string' ? text.trim() : '';
        if (!text || [...text].length > 200) throw new Error('请输入 1–200 个字符');
      }
      member.lastChat = now;
      addMessage(room, {
        kind: reaction ? 'reaction' : 'chat', from: member.id, name: member.name, text,
      });
      publish(room);
    });

    inRoom('voice:join', (room, member) => {
      if (room.score && !isScorePlayer(member)) throw new Error('展示设备仅可查看积分');
      if (!member.voice && [...room.members.values()].filter(player => player.voice).length >= voiceLimit(room)) {
        throw new Error('语音频道已满');
      }
      member.voice = true;
      publish(room);
    });

    inRoom('voice:leave', (room, member) => {
      member.voice = false;
      publish(room);
    });

    inRoom('voice:token', async (room, member) => {
      if (!member.voice) throw new Error('请先加入语音');
      const voiceConfig = config?.voice() ?? voiceEnv;
      if (!voiceConfig.url || !voiceConfig.appId || !voiceConfig.secret) {
        throw new Error('语音服务尚未配置');
      }
      const response = await fetch(voiceConfig.url, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + voiceConfig.secret,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          appId: voiceConfig.appId,
          room: room.code,
          identity: member.id,
          name: member.name,
          metadata: JSON.stringify({ room: room.code, memberId: member.id }),
        }),
      });
      let result;
      try { result = await response.json(); } catch { result = null; }
      if (!response.ok || !result?.token || !result?.url) {
        throw new Error(result?.error || '语音服务暂时不可用');
      }
      return result;
    });

    socket.on('disconnect', reason => {
      if (!socket.data.membership) return;
      const current = socket.data.membership;
      const room = rooms.get(current?.code);
      const member = room?.members.get(current?.id);
      if (!member || member.socketId !== socket.id) return;
      clearMusicGrace(member);
      // A transport interruption is not an explicit departure. Only a member
      // who explicitly joined listening receives the longer background lease.
      // The existing short grace for non-listeners remains unchanged.
      const grace = room.music && ['transport close', 'transport error', 'ping timeout'].includes(reason)
        ? Math.max(0, Math.min(reconnectWindow, member.musicListening ? musicListeningGrace : musicReconnectGrace,
          (member.musicSessionExpiresAt ?? 0) - Date.now())) : 0;
      if (grace) {
        member.musicGraceUntil = Date.now() + grace;
        closeMedia(member, stream => stream.kind === 'stream' && allowedStream(room.music, stream.id) &&
          (member.musicListening || stream.id === room.music.current?.id));
        member.musicGraceTimer = setTimeout(() => {
          clearMusicGrace(member);
          if (!member.socketId) { member.musicListening = false; closeMedia(member); publish(room); }
        }, grace);
        member.musicGraceTimer.unref();
      } else { member.musicListening = false; closeMedia(member); }
      member.socketId = null;
      member.voice = false;
      member.disconnectedAt = Date.now();
      if (!room.score) scheduleDisconnectHosting(room, member, publish, timings.disconnectHostingGrace);
      if (!humanMembers(room).some(player => player.socketId)) room.emptySince ??= Date.now();
      if (room.score) backgroundSave(room);
      publish(room);
    });
  });

  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.values()]) keepRoom(room, now);
    for (const [key, attempts] of creationAttempts) if (now - attempts.at >= 60_000) creationAttempts.delete(key);
  }, sweepInterval);
  timer.unref();
  return {
    resetMusic() {
      for (const room of rooms.values()) {
        if (!room.music) continue;
        const { permissions, version } = room.music;
        stopMusic(room.music);
        room.music = createMusicRoom();
        room.music.permissions = permissions;
        room.music.version = version + 1;
        for (const member of room.members.values()) {
          clearMusicGrace(member);
          closeMedia(member);
          member.musicAccess = randomUUID();
          member.musicListening = false;
        }
        addMessage(room, { kind: 'system', text: '音乐服务配置已更新，播放队列已重置。' });
        publish(room);
      }
    },
    stats() {
      const active = [...rooms.values()].filter(room => humanMembers(room).some(m => m.socketId));
      return { rooms: active.length, online: active.reduce((sum, room) => sum + humanMembers(room).filter(m => m.socketId).length, 0),
        musicRooms: active.filter(room => room.music).length };
    },
    mediaAccess(code, key, session, kind, id) {
      const room = rooms.get(code);
      if (!room?.music || !session || (session.room && session.roomId !== room.id)) return null;
      const member = humanMembers(room).find(m => m.musicAccess === key && m.musicSubject === session.subject &&
        (m.socketId || (m.musicListening && m.musicGraceUntil > Date.now() && kind === 'stream' &&
          !room.music.paused && room.music.current?.id === id)));
      if (!member || (kind === 'stream' ? !allowedStream(room.music, id) : !allowedCover(room.music, id))) return null;
      member.mediaStreams ??= new Set();
      if (member.mediaStreams.size >= 12) return null;
      return abort => {
        const stream = { kind, id, abort };
        member.mediaStreams.add(stream);
        return () => member.mediaStreams.delete(stream);
      };
    },
    roomExists(code, id) {
      const room = rooms.get(code);
      return room?.id === id && keepRoom(room, Date.now());
    },
    redeemInvite(code, token) {
      if (typeof code !== 'string' || typeof token !== 'string') return null;
      const room = rooms.get(code);
      const now = Date.now();
      if (room?.invite?.token !== token || room.invite.expiresAt <= now || !keepRoom(room, now)) return null;
      return room.id;
    },
    revokeMusicAccess() {
      for (const room of rooms.values()) {
        if (!room.music) continue;
        for (const member of room.members.values()) {
          clearMusicGrace(member); closeMedia(member); member.musicListening = false;
          member.musicAccess = randomUUID();
        }
      }
    },
    clearInvites() {
      for (const room of rooms.values()) { room.invite = null; if (room.score) backgroundSave(room); }
    },
    close() {
      clearInterval(timer);
      for (const room of rooms.values()) {
        if (room.score) backgroundSave(room);
        stopClock(room.match);
        stopBot(room);
        stopMusic(room.music);
        for (const member of room.members.values()) { clearMusicGrace(member); closeMedia(member); clearDisconnectTimer(member); }
      }
    },
  };
}
