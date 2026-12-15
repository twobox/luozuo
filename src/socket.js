import { io } from 'socket.io-client';

export const socket = io({ autoConnect: false, reconnectionDelayMax: 4000, timeout: 7000 });

export async function request(event, data = {}) {
  if (!socket.connected) throw new Error('网络正在重连，请稍后再试');
  let response;
  try {
    response = await socket.timeout(6500).emitWithAck(event, data);
  } catch {
    throw new Error('连接超时，请重试');
  }
  if (response.error) throw new Error(response.error);
  return response;
}
