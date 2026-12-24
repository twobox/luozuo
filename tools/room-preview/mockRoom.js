import { BOT_NAME, botDifficultyLabel, botSupported } from '../../shared/bots.js';
import { chatVoiceById, gameById, reactions } from '../../shared/games.js';

export const SELF = 'preview-self';
export const FRIEND = 'preview-friend';
export const OBSERVER = 'preview-observer';
const member = (id, name, avatarId, online = true, voice = false) => ({ id, name, avatarId, online, voice });
const seatsFor = game => {
  const count = ['music-room', 'voice-room'].includes(game) ? 0 : game === 'doudizhu' ? 3 : game === 'fengxin-mahjong' ? 4 : 2;
  return Array.from({ length: count }, (_, i) => ({
    id: game === 'gomoku' ? ['black', 'white'][i] : `seat${i + 1}`,
    label: game === 'gomoku' ? ['黑方', '白方'][i] : `${i + 1} 号位`,
    playerId: i === 0 ? SELF : null,
    ready: false,
  }));
};
const maxMessages = 100;

export function appendMessage(room, message) {
  const serial = Number(room.messages.at(-1)?.id?.split('-').at(-1) ?? 0) + 1;
  return { ...room, messages: [...room.messages, { ...message, id: `preview-message-${serial}` }].slice(-maxMessages) };
}

export function createMockRoom(game = 'gomoku') {
  const room = {
    code: 'PREV23', game, title: '公共房间参考模板', selfId: SELF, hostId: SELF,
    members: [member(SELF, '预览玩家', 'cat'), member(FRIEND, '示例好友', 'fox', true, true), member(OBSERVER, '离线访客', 'panda', false)],
    seats: seatsFor(game), scores: { [SELF]: 0, [FRIEND]: 0 }, match: null, messages: [],
  };
  return [
    { kind: 'system', text: '这是本地模拟房间，所有成员与消息均为示例。' },
    { kind: 'chat', from: FRIEND, name: '示例好友', text: '准备好了吗？' },
    { kind: 'chat', from: SELF, name: '预览玩家', text: '马上就来。' },
  ].reduce(appendMessage, room);
}

export function incomingMessage(room, text = '你好！这是一条模拟的新消息。') {
  const friend = room.members.find(item => item.id === FRIEND);
  return appendMessage(room, { kind: 'chat', from: FRIEND, name: friend.name, text });
}

export function historyMessages(room, count = 30) {
  return Array.from({ length: count }, (_, i) => `模拟历史消息 ${i + 1}：下一局一起玩。`).reduce(incomingMessage, room);
}

// Demonstrate display states only. No game, scoring or matchmaking rules.
export function setMatchScene(room, scene) {
  if (scene === 'waiting' || !room.seats.length) return { ...room, match: null,
    members: room.members.map(item => item.id === FRIEND ? { ...item, online: true, voice: true } : item) };
  const seats = room.seats.map((seat, index) => ({ ...seat, ready: true,
    playerId: index === 0 ? SELF : index === 1 ? FRIEND : seat.playerId === SELF || seat.playerId === FRIEND ? null : seat.playerId }));
  const occupied = new Set(seats.map(seat => seat.playerId));
  const members = room.members.filter(item => !item.bot || occupied.has(item.id))
    .map(item => item.id === FRIEND ? { ...item, online: scene !== 'managed', voice: scene !== 'managed' } : item);
  const otherSeat = seats[1]?.id;
  return {
    ...room, seats, members,
    match: { turn: seats[0].id, result: scene === 'finished' ? { preview: true } : null,
      managedSeats: scene === 'managed' && otherSeat ? { [otherSeat]: true } : {},
      disconnectManagedSeats: scene === 'managed' && otherSeat ? { [otherSeat]: true } : {} },
  };
}

export function setMemberVoice(room, id, enabled) {
  return { ...room, members: room.members.map(item => item.id === id ? { ...item, voice: enabled } : item) };
}

export function applyRoomAction(room, event, payload = {}) {
  const active = Boolean(room.match && !room.match.result);
  switch (event) {
    case 'chat:send': {
      const self = room.members.find(item => item.id === SELF);
      let message;
      if (payload.voice) {
        const item = chatVoiceById.get(payload.voice);
        if (!item) throw new Error('未知的快捷语音');
        // Intentionally omit audio src: the preview tests UI and cooldown only.
        message = { kind: 'voice', text: item.text };
      } else if (payload.reaction) {
        if (!reactions.includes(payload.reaction)) throw new Error('未知表情');
        message = { kind: 'reaction', text: payload.reaction };
      } else {
        const text = typeof payload.text === 'string' ? payload.text.trim() : '';
        if (!text || [...text].length > 200) throw new Error('请输入 1–200 个字符');
        message = { kind: 'chat', text };
      }
      return appendMessage(room, { ...message, from: SELF, name: self.name });
    }
    case 'room:seat': {
      if (active) throw new Error('模拟对局进行中');
      if (payload.seatId !== null && !room.seats.some(seat => seat.id === payload.seatId && !seat.playerId)) throw new Error('座位不可用');
      return { ...room, seats: room.seats.map(seat => seat.id === payload.seatId ? { ...seat, playerId: SELF, ready: false }
        : seat.playerId === SELF ? { ...seat, playerId: null, ready: false } : seat) };
    }
    case 'room:bot': {
      if (active) throw new Error('模拟对局进行中');
      if (payload.action === 'remove') {
        if (!room.members.some(item => item.id === payload.botId && item.bot)) throw new Error('机器人不存在');
        return { ...room, members: room.members.filter(item => item.id !== payload.botId),
          seats: room.seats.map(seat => seat.playerId === payload.botId ? { ...seat, playerId: null, ready: false } : seat) };
      }
      if (!botSupported(room.game) || !room.seats.some(seat => seat.id === payload.seatId && !seat.playerId)) throw new Error('不能添加机器人');
      const id = `preview-bot-${payload.seatId}`;
      const bot = { ...member(id, BOT_NAME, undefined), bot: true, botDifficultyName: botDifficultyLabel(payload.difficulty) };
      return { ...room, members: [...room.members, bot], seats: room.seats.map(seat => seat.id === payload.seatId ? { ...seat, playerId: id, ready: true } : seat) };
    }
    case 'room:game': {
      if (active || !gameById.get(payload.game)?.available) throw new Error('无法切换游戏');
      // Change the template title and representative seat count, not the real game.
      return { ...room, game: payload.game, seats: seatsFor(payload.game), match: null,
        members: room.members.filter(item => !item.bot).map(item => item.id === FRIEND ? { ...item, online: true, voice: true } : item), scores: {} };
    }
    default: throw new Error(`预览未实现操作：${event}`);
  }
}
