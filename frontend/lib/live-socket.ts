"use client";

import { io, type Socket } from 'socket.io-client';
import { authStorage } from './auth-storage';
import { API_URL } from './api';

/**
 * Phase 9 — Socket.IO helper for namespace /live.
 * Auth via handshake.auth.token (never query). Reconnect re-joins handled by hook.
 */
export type LiveSocket = Socket;

export function createLiveSocket(): LiveSocket {
  const origin = new URL(API_URL).origin;
  return io(`${origin}/live`, {
    auth: (cb) => {
      cb({ token: authStorage.getAccessToken() ?? '' });
    },
    transports: ['websocket', 'polling'],
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 1000,
  });
}

/** Emit and settle on the ack (success) or the first live:error (failure). */
export function emitWithAck<T>(
  socket: LiveSocket,
  event: string,
  payload: unknown,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onError = (err: unknown) => {
      clearTimeout(timer);
      socket.off('live:error', onError);
      const detail = (err ?? {}) as { message?: string; code?: string };
      reject(
        Object.assign(new Error(detail.message ?? String(err)), { code: detail.code ?? 'ERROR' }),
      );
    };
    const timer = setTimeout(() => {
      socket.off('live:error', onError);
      reject(new Error(`ack timeout: ${event}`));
    }, 8000);
    socket.on('live:error', onError);
    socket.emit(event, payload, (res: unknown) => {
      clearTimeout(timer);
      socket.off('live:error', onError);
      resolve(res as T);
    });
  });
}
