/**
 * Phase 9 — expected realtime business errors.
 * WsExceptionFilter maps these 1:1 to `live:error { code, message }`
 * without logging a stack (no internal leak to the client).
 */
export class RealtimeError extends Error {
  constructor(
    public readonly code:
      | 'NOT_FOUND'
      | 'NOT_LIVE'
      | 'VALIDATION'
      | 'FORBIDDEN'
      | 'PARENT_MISMATCH'
      | 'RATE_LIMITED'
      | 'RATE_LIMIT_UNAVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'RealtimeError';
  }
}
