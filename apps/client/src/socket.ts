import { io, Socket } from 'socket.io-client';
import { AckResponse } from '@uno/shared';
import { CLIENT_CONFIG } from './config';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(CLIENT_CONFIG.serverUrl || undefined, {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
  }
  return socketInstance;
}

export function emitWithAck<TPayload, TResult = undefined>(
  event: string,
  payload?: TPayload,
  timeoutMs = 8000,
): Promise<AckResponse<TResult>> {
  const socket = getSocket();
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: 'Server took too long to respond.' });
      }
    }, timeoutMs);

    const handleAck = (response: AckResponse<TResult>) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(response ?? { ok: false, error: 'Unexpected empty response.' });
      }
    };

    if (payload === undefined) {
      socket.emit(event, handleAck);
    } else {
      socket.emit(event, payload, handleAck);
    }
  });
}
