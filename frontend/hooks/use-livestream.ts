"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createLiveSocket, type LiveSocket } from '../lib/live-socket';
import type { Product } from '../lib/api';

export interface LiveComment {
  id: string;
  livestreamId: string;
  userId: string;
  user?: { id: string; fullName: string };
  content: string;
  parentId: string | null;
  createdAt: string;
}

export interface ProductPricingUpdate {
  productId: string;
  price: string;
  discountPercent: number;
  discountEndsAt: string | null;
  finalPrice: string;
}

export interface UseLivestreamState {
  socket: LiveSocket | null;
  connected: boolean;
  error: string | null;
  status: 'LIVE' | 'ENDED' | null;
  viewerCount: number | null;
  likeCount: number | null;
  /** Legacy singular pin (first of the pinned set) — kept for old consumers. */
  pinnedProductId: string | null;
  /** Full product snapshot from the latest live:product-pinned broadcast. */
  pinnedProduct: Product | null;
  /** Multi-pin: ordered pinned product ids (server truth on join/pin/unpin). */
  pinnedProductIds: string[];
  /** Multi-pin: product snapshots keyed by id, from pin broadcasts. */
  pinnedProducts: Record<string, Product>;
  /** Latest authoritative pricing overlay received for products in this room. */
  productPricing: Record<string, ProductPricingUpdate>;
  comments: LiveComment[];
  join(livestreamId: string): void;
  leave(livestreamId: string): void;
  sendComment(livestreamId: string, content: string): void;
  sendReply(livestreamId: string, content: string, parentId: string): void;
  like(livestreamId: string): void;
  unlike(livestreamId: string): void;
  pinProduct(livestreamId: string, productId: string): void;
  /** With productId unpins one product; without it clears the room (legacy). */
  unpinProduct(livestreamId: string, productId?: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

function isLiveComment(value: unknown): value is LiveComment {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.livestreamId === 'string' &&
    typeof value.userId === 'string' &&
    typeof value.content === 'string' &&
    (value.parentId === null || typeof value.parentId === 'string') &&
    typeof value.createdAt === 'string'
  );
}

function isPricingUpdate(value: unknown): value is ProductPricingUpdate {
  return (
    isRecord(value) &&
    typeof value.productId === 'string' &&
    typeof value.price === 'string' &&
    typeof value.discountPercent === 'number' &&
    (value.discountEndsAt === null || typeof value.discountEndsAt === 'string') &&
    typeof value.finalPrice === 'string'
  );
}

/** Client-only Socket.IO lifecycle with reconnect room restoration. */
export function useLivestream(activeLivestreamId: string | null): UseLivestreamState {
  const [socket, setSocket] = useState<LiveSocket | null>(null);
  const socketRef = useRef<LiveSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'LIVE' | 'ENDED' | null>(null);
  const statusRef = useRef<'LIVE' | 'ENDED' | null>(null);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [likeCount, setLikeCount] = useState<number | null>(null);
  const [pinnedProductId, setPinnedProductId] = useState<string | null>(null);
  const [pinnedProduct, setPinnedProduct] = useState<Product | null>(null);
  const [pinnedProductIds, setPinnedProductIds] = useState<string[]>([]);
  const [pinnedProducts, setPinnedProducts] = useState<Record<string, Product>>({});
  const [productPricing, setProductPricing] = useState<Record<string, ProductPricingUpdate>>({});
  const [comments, setComments] = useState<LiveComment[]>([]);
  const currentRoomRef = useRef<string | null>(activeLivestreamId);
  const enabled = activeLivestreamId != null;

  const resetRoomState = useCallback(() => {
    statusRef.current = null;
    setStatus(null);
    setViewerCount(null);
    setLikeCount(null);
    setPinnedProductId(null);
    setPinnedProduct(null);
    setPinnedProductIds([]);
    setPinnedProducts({});
    setProductPricing({});
    setComments([]);
    setError(null);
  }, []);

  const applyJoinAck = useCallback((ack: unknown) => {
    if (!isRecord(ack)) {
      setError('Phản hồi realtime không hợp lệ.');
      return;
    }
    // Drop late acks for a room the hook has already left.
    if (typeof ack.livestreamId === 'string' && ack.livestreamId !== currentRoomRef.current) {
      return;
    }
    // A join ack can race an ENDED broadcast. The terminal state wins.
    if (statusRef.current === 'ENDED' && ack.status !== 'ENDED') {
      return;
    }
    if (ack.status === 'LIVE' || ack.status === 'ENDED') {
      statusRef.current = ack.status;
      setStatus(ack.status);
    }
    setViewerCount(typeof ack.viewerCount === 'number' ? ack.viewerCount : null);
    setLikeCount(typeof ack.likeCount === 'number' ? ack.likeCount : null);
    // Multi-pin list first; fall back to the legacy singular field for old servers.
    if (Array.isArray(ack.pinnedProductIds)) {
      const ids = ack.pinnedProductIds.filter((v): v is string => typeof v === 'string');
      setPinnedProductIds(ids);
      setPinnedProductId(ids[0] ?? null);
    } else {
      const legacy = typeof ack.pinnedProductId === 'string' ? ack.pinnedProductId : null;
      setPinnedProductId(legacy);
      setPinnedProductIds(legacy != null ? [legacy] : []);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
      return;
    }

    const liveSocket = createLiveSocket();
    socketRef.current = liveSocket;
    setSocket(liveSocket);

    const payloadMatchesRoom = (payload: unknown): payload is Record<string, unknown> => {
      if (!isRecord(payload)) return false;
      return typeof payload.livestreamId !== 'string' || payload.livestreamId === currentRoomRef.current;
    };
    const onConnect = () => {
      setConnected(true);
      setError(null);
      const roomId = currentRoomRef.current;
      if (roomId != null) liveSocket.emit('live:join', { livestreamId: roomId }, applyJoinAck);
    };
    const onDisconnect = () => setConnected(false);
    const onConnectError = (err: Error) => {
      setConnected(false);
      setError(err.message || 'Không thể kết nối realtime.');
    };
    const onViewerCount = (payload: unknown) => {
      if (payloadMatchesRoom(payload) && typeof payload.viewerCount === 'number') {
        setViewerCount(payload.viewerCount);
      }
    };
    const onLikeUpdate = (payload: unknown) => {
      if (payloadMatchesRoom(payload) && typeof payload.likeCount === 'number') {
        setLikeCount(payload.likeCount);
      }
    };
    const onStatusChanged = (payload: unknown) => {
      if (!isRecord(payload) || payload.livestreamId !== currentRoomRef.current) return;
      if (payload.status !== 'LIVE' && payload.status !== 'ENDED') return;
      if (statusRef.current === 'ENDED' && payload.status === 'LIVE') return;
      statusRef.current = payload.status;
      setStatus(payload.status);
      const roomId = currentRoomRef.current;
      if (roomId == null) return;
      if (payload.status === 'LIVE') {
        // Upgrade a scheduled status watcher into counted LIVE presence.
        liveSocket.emit('live:join', { livestreamId: roomId }, applyJoinAck);
      } else {
        // Preserve the ENDED state while removing viewer presence/server room.
        liveSocket.emit('live:leave', { livestreamId: roomId });
        setViewerCount(null);
      }
    };
    const onCommentNew = (payload: unknown) => {
      if (isLiveComment(payload) && payload.livestreamId === currentRoomRef.current) {
        setComments((prev) => [...prev, payload]);
      }
    };
    const onPinned = (payload: unknown) => {
      if (!payloadMatchesRoom(payload)) return;
      const productId = typeof payload.productId === 'string' ? payload.productId : null;
      const product = isRecord(payload.product) ? (payload.product as unknown as Product) : null;
      const serverIds = Array.isArray(payload.pinnedProductIds)
        ? payload.pinnedProductIds.filter((v): v is string => typeof v === 'string')
        : null;
      setPinnedProductIds((prev) => serverIds ?? (productId != null && !prev.includes(productId) ? [...prev, productId] : prev));
      setPinnedProductId((serverIds?.[0] ?? null) || productId);
      setPinnedProduct(product);
      if (productId != null && product != null) {
        setPinnedProducts((prev) => ({ ...prev, [productId]: product }));
      }
    };
    const onUnpinned = (payload: unknown) => {
      if (!payloadMatchesRoom(payload)) return;
      const productId = typeof payload.productId === 'string' ? payload.productId : null;
      const serverIds = Array.isArray(payload.pinnedProductIds)
        ? payload.pinnedProductIds.filter((v): v is string => typeof v === 'string')
        : null;
      setPinnedProductIds((prev) => {
        const next = serverIds ?? (productId != null ? prev.filter((id) => id !== productId) : []);
        setPinnedProductId(next[0] ?? null);
        return next;
      });
      if (productId == null) {
        setPinnedProduct(null);
        setPinnedProducts({});
      } else {
        setPinnedProduct((prev) => (prev?.id === productId ? null : prev));
        setPinnedProducts((prev) => {
          const next = { ...prev };
          delete next[productId];
          return next;
        });
      }
    };
    const onPricingUpdated = (payload: unknown) => {
      if (!payloadMatchesRoom(payload) || !Array.isArray(payload.products)) return;
      const updates = payload.products.filter(isPricingUpdate);
      if (updates.length === 0) return;
      setProductPricing((previous) => {
        const next = { ...previous };
        for (const update of updates) next[update.productId] = update;
        return next;
      });
      setPinnedProducts((previous) => {
        let changed = false;
        const next = { ...previous };
        for (const update of updates) {
          const product = next[update.productId];
          if (product == null) continue;
          next[update.productId] = { ...product, ...update };
          changed = true;
        }
        return changed ? next : previous;
      });
      setPinnedProduct((previous) => {
        if (previous == null) return previous;
        const update = updates.find((item) => item.productId === previous.id);
        return update == null ? previous : { ...previous, ...update };
      });
    };
    const onError = (payload: unknown) => {
      setError(isRecord(payload) && typeof payload.message === 'string' ? payload.message : 'Lỗi realtime.');
    };

    liveSocket.on('connect', onConnect);
    liveSocket.on('disconnect', onDisconnect);
    liveSocket.on('connect_error', onConnectError);
    liveSocket.on('live:viewer-count', onViewerCount);
    liveSocket.on('live:like-update', onLikeUpdate);
    liveSocket.on('live:status-changed', onStatusChanged);
    liveSocket.on('live:comment-new', onCommentNew);
    liveSocket.on('live:product-pinned', onPinned);
    liveSocket.on('live:product-unpinned', onUnpinned);
    liveSocket.on('live:product-pricing-updated', onPricingUpdated);
    liveSocket.on('live:error', onError);
    liveSocket.connect();

    return () => {
      liveSocket.off('connect', onConnect);
      liveSocket.off('disconnect', onDisconnect);
      liveSocket.off('connect_error', onConnectError);
      liveSocket.off('live:viewer-count', onViewerCount);
      liveSocket.off('live:like-update', onLikeUpdate);
      liveSocket.off('live:status-changed', onStatusChanged);
      liveSocket.off('live:comment-new', onCommentNew);
      liveSocket.off('live:product-pinned', onPinned);
      liveSocket.off('live:product-unpinned', onUnpinned);
      liveSocket.off('live:product-pricing-updated', onPricingUpdated);
      liveSocket.off('live:error', onError);
      liveSocket.disconnect();
      if (socketRef.current === liveSocket) socketRef.current = null;
    };
  }, [enabled, applyJoinAck]);

  useEffect(() => {
    const previous = currentRoomRef.current;
    if (previous === activeLivestreamId) return;
    const liveSocket = socketRef.current;
    if (previous != null && liveSocket?.connected) {
      liveSocket.emit('live:leave', { livestreamId: previous });
    }
    currentRoomRef.current = activeLivestreamId;
    resetRoomState();
    if (activeLivestreamId != null && liveSocket?.connected) {
      liveSocket.emit('live:join', { livestreamId: activeLivestreamId }, applyJoinAck);
    }
  }, [activeLivestreamId, applyJoinAck, resetRoomState]);

  const join = useCallback((livestreamId: string) => {
    if (currentRoomRef.current !== livestreamId) resetRoomState();
    currentRoomRef.current = livestreamId;
    socketRef.current?.emit('live:join', { livestreamId }, applyJoinAck);
  }, [applyJoinAck, resetRoomState]);

  const leave = useCallback((livestreamId: string) => {
    if (currentRoomRef.current === livestreamId) currentRoomRef.current = null;
    socketRef.current?.emit('live:leave', { livestreamId });
  }, []);

  const sendComment = useCallback((livestreamId: string, content: string) => {
    socketRef.current?.emit('live:comment', { livestreamId, content });
  }, []);
  const sendReply = useCallback((livestreamId: string, content: string, parentId: string) => {
    socketRef.current?.emit('live:reply', { livestreamId, content, parentId });
  }, []);
  const like = useCallback((livestreamId: string) => socketRef.current?.emit('live:like', { livestreamId }), []);
  const unlike = useCallback((livestreamId: string) => socketRef.current?.emit('live:unlike', { livestreamId }), []);
  const pinProduct = useCallback((livestreamId: string, productId: string) => {
    socketRef.current?.emit('live:pin-product', { livestreamId, productId });
  }, []);
  const unpinProduct = useCallback((livestreamId: string, productId?: string) => {
    socketRef.current?.emit(
      'live:unpin-product',
      productId != null ? { livestreamId, productId } : { livestreamId },
    );
  }, []);

  return {
    socket,
    connected,
    error,
    status,
    viewerCount,
    likeCount,
    pinnedProductId,
    pinnedProduct,
    pinnedProductIds,
    pinnedProducts,
    productPricing,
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
