"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { createLiveSocket, type LiveSocket } from '../lib/live-socket';

export interface LiveComment {
  id: string;
  livestreamId: string;
  userId: string;
  user?: { id: string; fullName: string };
  content: string;
  parentId: string | null;
  createdAt: string;
}

export interface UseLivestreamState {
  socket: LiveSocket | null;
  connected: boolean;
  error: string | null;
  viewerCount: number | null;
  likeCount: number | null;
  pinnedProductId: string | null;
  comments: LiveComment[];
  join(livestreamId: string): void;
  leave(livestreamId: string): void;
  sendComment(livestreamId: string, content: string): void;
  sendReply(livestreamId: string, content: string, parentId: string): void;
  like(livestreamId: string): void;
  unlike(livestreamId: string): void;
  pinProduct(livestreamId: string, productId: string): void;
  unpinProduct(livestreamId: string): void;
}

/**
 * Phase 9 — lifecycle: connect → join → listeners → leave → disconnect.
 * Reconnect automatically re-joins the last room. Consumers only handle state.
 */
export function useLivestream(activeLivestreamId: string | null): UseLivestreamState {
  // Socket is created lazily once per mount — no setState-in-effect needed.
  const [socket] = useState<LiveSocket>(() => createLiveSocket());
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [likeCount, setLikeCount] = useState<number | null>(null);
  const [pinnedProductId, setPinnedProductId] = useState<string | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const currentRoomRef = useRef<string | null>(null);

  useEffect(() => {
    const liveSocket = socket;

    const onConnect = () => {
      setConnected(true);
      setError(null);
      if (currentRoomRef.current != null) {
        liveSocket.emit('live:join', { livestreamId: currentRoomRef.current });
      } else if (activeLivestreamId != null) {
        liveSocket.emit('live:join', { livestreamId: activeLivestreamId });
        currentRoomRef.current = activeLivestreamId;
      }
    };
    const onDisconnect = () => setConnected(false);
    const onViewerCount = (p: { viewerCount: number | null }) =>
      setViewerCount((p as { viewerCount: number }).viewerCount);
    const onLikeUpdate = (p: { likeCount: number | null }) =>
      setLikeCount((p as { likeCount: number | null }).likeCount);
    const onCommentNew = (p: LiveComment) => setComments((prev) => [...prev, p]);
    const onPinned = (p: { productId: string | null }) =>
      setPinnedProductId((p as { productId: string | null }).productId ?? null);
    const onUnpinned = () => setPinnedProductId(null);
    const onError = (p: { message?: string; code?: string }) =>
      setError((p as { message: string }).message ?? String(p));

    liveSocket.on('connect', onConnect);
    liveSocket.on('disconnect', onDisconnect);
    liveSocket.on('live:viewer-count', onViewerCount);
    liveSocket.on('live:like-update', onLikeUpdate);
    liveSocket.on('live:comment-new', onCommentNew);
    liveSocket.on('live:product-pinned', onPinned);
    liveSocket.on('live:product-unpinned', onUnpinned);
    liveSocket.on('live:error', onError);
    liveSocket.connect();

    return () => {
      liveSocket.off('connect', onConnect);
      liveSocket.off('disconnect', onDisconnect);
      liveSocket.off('live:viewer-count', onViewerCount);
      liveSocket.off('live:like-update', onLikeUpdate);
      liveSocket.off('live:comment-new', onCommentNew);
      liveSocket.off('live:product-pinned', onPinned);
      liveSocket.off('live:product-unpinned', onUnpinned);
      liveSocket.off('live:error', onError);
      liveSocket.disconnect();
      liveSocket.removeAllListeners();
    };
    // Reconnect re-join is driven by the liveSocket singleton; active prop is
    // initial only — later joins go through `join()`.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, []);

  useEffect(() => {
    if (activeLivestreamId != null && socket?.connected) {
      if (currentRoomRef.current != null && currentRoomRef.current !== activeLivestreamId) {
        socket.emit('live:leave', { livestreamId: currentRoomRef.current });
      }
      socket.emit('live:join', { livestreamId: activeLivestreamId });
      currentRoomRef.current = activeLivestreamId;
    }
  }, [activeLivestreamId, socket]);

  const join = useCallback(
    (livestreamId: string) => {
      currentRoomRef.current = livestreamId;
      if (socket == null) return;
      socket.emit('live:join', { livestreamId });
    },
    [socket],
  );

  const leave = useCallback(
    (livestreamId: string) => {
      if (currentRoomRef.current === livestreamId) {
        currentRoomRef.current = null;
      }
      socket?.emit('live:leave', { livestreamId });
    },
    [socket],
  );

  const sendComment = useCallback(
    (livestreamId: string, content: string) => {
      socket?.emit('live:comment', { livestreamId, content });
    },
    [socket],
  );

  const sendReply = useCallback(
    (livestreamId: string, content: string, parentId: string) => {
      socket?.emit('live:reply', { livestreamId, content, parentId });
    },
    [socket],
  );

  const like = useCallback((livestreamId: string) => socket?.emit('live:like', { livestreamId }), [socket]);
  const unlike = useCallback(
    (livestreamId: string) => socket?.emit('live:unlike', { livestreamId }),
    [socket],
  );
  const pinProduct = useCallback(
    (livestreamId: string, productId: string) =>
      socket?.emit('live:pin-product', { livestreamId, productId }),
    [socket],
  );
  const unpinProduct = useCallback(
    (livestreamId: string) => socket?.emit('live:unpin-product', { livestreamId }),
    [socket],
  );

  return {
    socket,
    connected,
    error,
    viewerCount,
    likeCount,
    pinnedProductId,
    comments,
    join,
    leave,
    sendComment,
    sendReply,
    like,
    unlike,
    pinProduct,
    unpinProduct,
  };
}
