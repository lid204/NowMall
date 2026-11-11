# Phase 13 — NowMall Streaming Infrastructure (RTMP → HLS)

Pipeline: `OBS / camera → RTMP ingest (1935) → nginx-rtmp → HLS → <video>`.
Socket.IO carries interaction only (comments/reply/like/pin/viewer-count) — never video.
No WebRTC, no LiveKit, no third-party streaming platform.

## 1. Start / stop

```powershell
# Build the streaming image (nginx + nginx-rtmp from source, non-root runtime)
docker compose -f docker-compose.streaming.yml build streaming

# Start (does NOT touch the existing Redis container or app ports)
docker compose -f docker-compose.streaming.yml up -d streaming

# Liveness (proves the HLS endpoint is up — NOT that a stream is playing)
curl http://localhost:8080/healthz   # → ok

# Logs
docker logs -f nowmall-streaming

# Stop
docker compose -f docker-compose.streaming.yml down
```

`docker/streaming/hls/` holds runtime playlists/segments only (git-ignored).
nginx-rtmp rotates it itself (`hls_cleanup`); nothing else is deleted.

## 2. Publish (OBS)

1. Open `/seller/livestreams` (seller) or `/admin/livestreams` (admin).
2. Start the livestream (status → LIVE) and open the studio.
3. The **“Cài đặt phát sóng (OBS)”** panel shows, owner-only:
   - RTMP Server — e.g. `rtmp://localhost:1935/live`
   - Stream Name — `<livestreamId>.<streamKey>`
   - Stream Key — the secret part (masked by default, copy button)
   - HLS playback URL — e.g. `http://localhost:8080/<livestreamId>/index.m3u8`
4. OBS → Settings → Stream → Service “Custom” → paste RTMP Server + Stream Name.

## 3. Publish authorisation (security)

The RTMP stream name carries the key: `<livestreamId>.<streamKey>`.
Stream keys are **HMAC-derived, never stored** — no migration, no plaintext
key in the database, Git, the frontend bundle or logs:

```
streamKey = base64url(HMAC-SHA256(STREAM_KEY_SECRET, livestreamId))[0..31]
```

`nginx-rtmp on_publish` posts to `POST /streaming/publish`, which verifies
key + LIVE status before nginx accepts the session. A wrong key, a key for a
different livestream, or a non-LIVE livestream is rejected (401 → session
dropped). Owner-only ingest settings live at `GET /streaming/ingest/:id`
(SELLER via shop ownership, ADMIN via SUPER scope — never in public payloads).

Env vars (see `.env.example` — real secrets live only in local `.env`):
- `STREAM_KEY_SECRET` — HMAC secret (backend). Rotating it invalidates all keys.
- `RTMP_PUBLIC_INGEST_BASE` — public RTMP URL OBS uses.
- `HLS_PUBLIC_BASE_URL` + `NEXT_PUBLIC_HLS_BASE_URL` — public HLS the browser loads.
- `RTMP_PUBLISH_AUTH_URL` — **internal** on_publish target (compose only), e.g.
  `http://backend:3001/streaming/publish`.

Without `RTMP_PUBLISH_AUTH_URL` the template renders no `on_publish` guard:
dev-usable, **NOT production-ready** — see `GET /streaming/status`.

## 4. Play (browser)

`/livestreams/[id]` plays only when status is LIVE **and** a manifest exists.
Safari/iOS uses native HLS; Chrome/Firefox/Edge use hls.js (lazy-loaded).
States: not-configured / starting / waiting-stream (LIVE but no manifest yet,
auto-retries) / playing / error / ended. Player, listeners and media resources
are torn down on unmount or livestream change. Phase 12 buy flow (Cart +
Checkout + VNPAY) is untouched.

## 5. Production-readiness (honest status)

`GET /streaming/status` reports `{ configured, publishAuth, hlsBaseConfigured }`.
This phase is **not** claimed production-ready without: publish auth actually
wired (`RTMP_PUBLISH_AUTH_URL` set), access limits on the RTMP/HLS ports, and
the E2E checks in the Phase 13 report.
