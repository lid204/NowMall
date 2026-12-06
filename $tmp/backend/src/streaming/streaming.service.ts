import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Phase 13 — RTMP publish authorisation.
 *
 * Design decision: NO new table, NO migration. The stream key is *derived*,
 * never stored:
 *
 *     streamKey = base64url(HMAC-SHA256(STREAM_KEY_SECRET, livestreamId))[0..43]
 *
 * Why this satisfies the Phase 13 constraints:
 *   * Not guessable — 256 bits of HMAC output, and the secret lives in the
 *     environment, never in Git or in the frontend bundle.
 *   * No plaintext key anywhere — it is recomputed, not read from a column, so
 *     a database dump contains no publish credentials.
 *   * Rotatable — changing STREAM_KEY_SECRET invalidates every existing key
 *     (publishers must re-configure OBS).
 *   * Per-session by construction — the key is bound to one livestream id, so a
 *     publisher cannot reuse a valid key on someone else's livestream.
 *
 * The publisher presents the livestream id as the RTMP stream name with the
 * key in the query string (`?key=`); `on_publish` in nginx.conf forwards both
 * here and nginx accepts the session only on a 2xx.
 */

const KEY_LENGTH = 32;

export interface IngestEndpoints {
  /** Public RTMP URL the seller/admin points OBS at (from RTMP_PUBLIC_INGEST_BASE). */
  rtmpBase: string;
  /** Public HLS URL a browser loads (from HLS_PUBLIC_BASE_URL). */
  hlsBase: string;
}

@Injectable()
export class StreamingService {
  private readonly logger = new Logger(StreamingService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Public endpoints. Internal container-to-container URLs are deliberately
   * NOT configurable here — they live only in the compose file, so a host IP
   * can never leak into an API response or the frontend bundle.
   */
  getPublicEndpoints(): IngestEndpoints {
    return {
      rtmpBase: (process.env.RTMP_PUBLIC_INGEST_BASE ?? '').replace(/\/+$/, ''),
      hlsBase: (process.env.HLS_PUBLIC_BASE_URL ?? '').replace(/\/+$/, ''),
    };
  }

  /** True when a stream key can actually be derived (secret configured). */
  isConfigured(): boolean {
    return this.readSecret() != null;
  }

  /**
   * Derive the stream key for a livestream.
   * Deterministic: the same livestream always yields the same key, so the
   * owner can re-open the studio and still see the OBS settings.
   */
  deriveStreamKey(livestreamId: string): string {
    const secret = this.readSecret();
    if (secret == null) {
      throw new UnauthorizedException('Streaming is not configured on this server.');
    }
    return createHmac('sha256', secret).update(`livestream:${livestreamId}`).digest('base64url').slice(0, KEY_LENGTH);
  }

  /**
   * Owner-facing ingest settings. Never include these in a public livestream
   * payload, a socket event, or any response a non-owner can read.
   *
   * The stream key travels in the RTMP *query string* (`?key=`), not in the
   * stream name: nginx-rtmp forwards query args to `on_publish` and the HLS
   * directory on disk is named by the livestream id alone. Public playback
   * URLs therefore never carry — and never need — the secret.
   */
  async ingestSettings(livestreamId: string): Promise<{
    livestreamId: string;
    streamName: string;
    streamKey: string;
    rtmpUrl: string;
    playbackUrl: string;
  }> {
    const { rtmpBase, hlsBase } = this.getPublicEndpoints();
    const streamKey = this.deriveStreamKey(livestreamId);
    return {
      livestreamId,
      streamKey,
      streamName: `${livestreamId}?key=${streamKey}`,
      rtmpUrl: rtmpBase === '' ? '' : `${rtmpBase}/${livestreamId}`,
      playbackUrl: `${hlsBase}/${livestreamId}/index.m3u8`,
    };
  }

  /**
   * `on_publish` target — called by the streaming server, not by a browser.
   *
   * Verifies, in order:
   *   1. the stream name is the livestream id and the args carry the key,
   *   2. the stream key against the HMAC (constant-time),
   *   3. that the livestream exists and is actually LIVE.
   *
   * Step 3 is what makes "don't publish to someone else's livestream" hold even
   * though this endpoint is unauthenticated: without a valid per-livestream key
   * there is nothing to impersonate, and a LIVE-only rule keeps SCHEDULED and
   * ENDED sessions unpublishable.
   */
  async authorizePublish(streamName: string, streamArgs = ''): Promise<{ livestreamId: string }> {
    const parsed = this.parsePublish(streamName, streamArgs);
    if (parsed == null) {
      this.logger.warn(`authorizePublish: malformed stream name`);
      throw new UnauthorizedException('Invalid stream name.');
    }
    if (!this.keyMatches(parsed.livestreamId, parsed.streamKey)) {
      this.logger.warn(`authorizePublish: bad stream key for livestream ${parsed.livestreamId}`);
      throw new UnauthorizedException('Invalid stream key.');
    }
    const stream = await this.prisma.livestream.findUnique({
      where: { id: parsed.livestreamId },
      select: { id: true, status: true },
    });
    if (stream == null) {
      throw new UnauthorizedException('Unknown livestream.');
    }
    if (stream.status !== 'LIVE') {
      throw new UnauthorizedException('Livestream is not live.');
    }
    return { livestreamId: stream.id };
  }

  // ── internals ───────────────────────────────────────────────────────

  private readSecret(): string | null {
    const secret = process.env.STREAM_KEY_SECRET;
    if (secret == null || secret.trim() === '') return null;
    return secret;
  }

  private parsePublish(
    streamName: string,
    streamArgs: string,
  ): { livestreamId: string; streamKey: string } | null {
    // Stream name is the livestream id; the key arrives in the RTMP query
    // string (?key=…). A planted '.' in the stream name cannot be mistaken
    // for a key delimiter.
    if (!/^[a-zA-Z0-9_-]+$/.test(streamName)) return null;
    // nginx-rtmp hands args as a raw query string; handle both `?key=` and
    // `key=` without pulling in a full URL parser.
    const query = streamArgs.startsWith('?') ? streamArgs.slice(1) : streamArgs;
    const m = /(?:^|&)key=([^&]+)/.exec(query);
    if (m == null) return null;
    const streamKey = m[1]!;
    if (streamKey === '') return null;
    return { livestreamId: streamName, streamKey };
  }

  private keyMatches(livestreamId: string, presented: string): boolean {
    const secret = this.readSecret();
    if (secret == null) return false;
    const expected = createHmac('sha256', secret)
      .update(`livestream:${livestreamId}`)
      .digest('base64url')
      .slice(0, KEY_LENGTH);
    const a = Buffer.from(expected);
    const b = Buffer.from(presented);
    // timingSafeEqual throws on length mismatch — compare lengths first.
    return a.length === b.length && timingSafeEqual(a, b);
  }
}