"use client";

// Phase 10 — seller live-moderation bridge over the Phase 9 socket hook.
// Adds lifecycle events the buyer room does not need:
//   - live:product-pinned / live:product-unpinned (already broadcast)
//   - live:started / live:stopped (derived from poll of stream status)
// Local-only; no new backend events (all moderations reuse Phase 9 events).

import { useCallback } from "react";
import { useLivestream } from "./use-livestream";

/**
 * Phase 10 — seller moderation session over the Phase 9 socket hook.
 *
 * Reuses the existing /live namespace and its events verbatim; this hook adds
 * no new socket events. Ownership and role checks stay server-side
 * (requireShopByOwnerId in RealtimeService), so the client only sends the
 * livestreamId + productId it legitimately owns.
 *
 * Listener lifecycle is owned by useLivestream: every listener is registered
 * once on mount and removed on unmount (no duplicates, no leaks).
 */
export function useSellerStudio(livestreamId: string | null) {
  const live = useLivestream(livestreamId);

  const pinProduct = useCallback(
    (productId: string) => {
      if (livestreamId == null) return;
      live.pinProduct(livestreamId, productId);
    },
    [live, livestreamId],
  );

  const unpinProduct = useCallback((productId?: string) => {
    if (livestreamId == null) return;
    live.unpinProduct(livestreamId, productId);
  }, [live, livestreamId]);

  return {
    ...live,
    pinProduct,
    unpinProduct,
  };
}

/** Shape of a studio-moderated comment with reply expansion for the dashboard. */
export type StudioComment = {
  id: string;
  userId: string;
  author: string;
  content: string;
  parentId: string | null;
  replies: StudioComment[];
  createdAt: string;
};

/** Fold the flat socket comment list into reply threads (parent → children). */
export function threadComments(
  flat: Array<{ id: string; userId: string; user?: { fullName: string }; content: string; parentId: string | null; createdAt: string }>,
): StudioComment[] {
  const byId = new Map<string, StudioComment>();
  const roots: StudioComment[] = [];
  for (const c of flat) {
    byId.set(c.id, {
      id: c.id,
      userId: c.userId,
      author: c.user?.fullName ?? c.userId,
      content: c.content,
      parentId: c.parentId,
      replies: [],
      createdAt: c.createdAt,
    });
  }
  for (const node of byId.values()) {
    if (node.parentId != null) {
      const parent = byId.get(node.parentId);
      if (parent != null) {
        parent.replies.push(node);
        continue;
      }
    }
    roots.push(node);
  }
  return roots;
}