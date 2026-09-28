/** Phase 9 realtime constants (shared by livestreams + realtime modules). */

/** Ephemeral keys of an ENDED stream linger 24h, then Redis reclaims them. */
export const REDIS_STREAM_TTL_SECONDS = 86_400;

/** Comment rate-limit: max 5 comments per 10s per user per livestream. */
export const COMMENT_RATE_WINDOW_SECONDS = 10;
export const COMMENT_RATE_MAX = 5;

/** Socket.IO room name: live:{livestreamId} — one socket max one room. */
export function liveRoomName(livestreamId: string): string {
  return `live:${livestreamId}`;
}
