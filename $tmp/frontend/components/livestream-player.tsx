"use client";

// Phase 13 — Livestream video surface.
//
// Pipeline: Camera → OBS/RTMP ingest → nginx-rtmp remux → a real `.m3u8`
// HLS manifest → <video>. There is deliberately no demo/mock/fallback media:
// if OBS or the HLS origin is unavailable, the player reports that state.
// Socket.IO carries only comments/reply/like/pin/viewer-count — never video.
//
// Playback prefers the browser's native HLS (Safari/iOS) and falls back to
// hls.js on Media Source Extensions browsers (Chrome/Firefox/Edge). hls.js is
// loaded lazily so the initial bundle stays lean; a browser whose engine says
// it can play HLS never downloads it at all.
//
// No RTMP key, no internal streaming URL, no video demo data is ever surfaced
// here — the HLS base URL is the only public address. The player never claims
// a stream is playing only because the database status says LIVE; it proves it
// by actually loading the manifest or by surfacing waiting/error.

/* eslint-disable react-hooks/set-state-in-effect */

import { memo, useEffect, useRef, useState } from "react";

export type PlayerStatus =
  | "not-configured"
  | "starting"
  | "waiting-stream"
  | "playing"
  | "error"
  | "ended"
  | "unsupported";

const STATUS_COPY: Record<PlayerStatus, { title: string; description: string }> = {
  "not-configured": {
    title: "Chưa có nguồn phát trực tiếp",
    description:
      "NowMall chưa bật streaming server cho phiên này. Vui lòng liên hệ quản trị viên để cấu hình.",
  },
  starting: {
    title: "Đang kết nối nguồn phát…",
    description: "Đang tải manifest HLS của phiên livestream.",
  },
  "waiting-stream": {
    title: "Đang chờ tín hiệu phát…",
    description: "Livestream đã bắt đầu nhưng tín hiệu video chưa sẵn sàng. Đang thử kết nối lại…",
  },
  playing: {
    title: "",
    description: "",
  },
  error: {
    title: "Không tải được nguồn phát",
    description: "Nguồn phát trực tiếp đang lỗi hoặc không khả dụng. Vui lòng thử lại sau.",
  },
  ended: {
    title: "Livestream đã kết thúc",
    description: "Phiên phát trực tiếp đã dừng. Bạn có thể xem lại bình luận bên dưới.",
  },
  unsupported: {
    title: "Trình duyệt chưa hỗ trợ HLS",
    description:
      "Trình duyệt này không hỗ trợ phát HLS qua Media Source Extensions hoặc native HLS. Vui lòng cập nhật trình duyệt.",
  },
};

/**
 * HLS manifest URL for a livestream.
 * Returns null until a public HLS base is configured via NEXT_PUBLIC_HLS_BASE_URL.
 */
export function hlsUrlFor(livestreamId: string): string | null {
  const base = process.env.NEXT_PUBLIC_HLS_BASE_URL;
  if (base == null || base.trim() === "") return null;
  return `${base.replace(/\/$/, "")}/${livestreamId}/index.m3u8`;
}

function LivestreamPlayerSurface({
  livestreamId,
  status,
  className,
  onStatusChange,
}: {
  livestreamId: string;
  /** Livestream lifecycle status from MySQL (source of truth). */
  status: "SCHEDULED" | "LIVE" | "ENDED";
  className?: string;
  /** Studio-only: lift HLS state so the OBS badge can derive 🟡/🟢 without a new endpoint. */
  onStatusChange?: (s: PlayerStatus) => void;
}) {  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<InstanceType<typeof import("hls.js").default> | null>(null);
  const playbackProvenRef = useRef(false);
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>("not-configured");
  const onStatusChangeRef = useRef(onStatusChange);
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  const report = (s: PlayerStatus) => {
    // Media/HLS callbacks run outside React's render path. A studio callback
    // must never be able to bubble an exception into Next's route boundary.
    try {
      if (s === "playing") playbackProvenRef.current = true;
      if (s === "not-configured" || s === "ended" || s === "error") {
        playbackProvenRef.current = false;
      }
      setPlayerStatus(s);
    } catch {
      // The component may have been disposed between an async HLS event and
      // this callback. There is no useful recovery work after unmount.
    }
    try {
      onStatusChangeRef.current?.(s);
    } catch {
      // Parent observers are optional; player playback must remain isolated
      // when one of them fails.
    }
  };

  const handlePlayable = () => {
    try {
      report("playing");
    } catch {
      // Media events are best-effort UI signals and must not crash the room.
    }
  };

  const handleWaiting = () => {
    try {
      // Once playback has been proven, transient buffer stalls must not put
      // the full "connecting" overlay back over the video.
      if (!playbackProvenRef.current) report("starting");
    } catch {
      // Keep a malformed/late media event outside the route error boundary.
    }
  };

  const handleVideoError = () => {
    try {
      report("error");
    } catch {
      // The fallback overlay is preferable to a page-level crash.
    }
  };

  const hlsUrl = hlsUrlFor(livestreamId);
  const hasSource = status === "LIVE" && hlsUrl != null;

  useEffect(() => {
    if (status === "ENDED") {
      destroyHls();
      report("ended");
      return undefined;
    }
    if (status === "SCHEDULED" || hlsUrl == null) {
      destroyHls();
      report("not-configured");
      return undefined;
    }

    const video = videoRef.current;
    if (video == null) return undefined;

    let cancelled = false;
    // Bounded retry for the "publisher just started, no segments yet" race.
    // A permanently missing/forbidden manifest must surface as an error
    // instead of retrying for the whole page lifetime.
    let networkRetries = 0;
    const MAX_NETWORK_RETRIES = 6;
    const retryTimers: number[] = [];

    function handleFatalError() {
      if (!cancelled) report("error");
    }

    // Native HLS (Safari/iOS) — no library needed.
    if (video.canPlayType("application/vnd.apple.mpegurl") !== "") {
      report("starting");
      video.src = hlsUrl;
      const onError = () => report("error");
      video.addEventListener("error", onError);
      return () => {
        cancelled = true;
        video.removeEventListener("error", onError);
        destroyHls();
        video.removeAttribute("src");
        video.load();
      };
    }

    // Every other modern browser (Chromium/Firefox) — MS/E + hls.js.
    // Import is lazy so the native-HLS code path never pays for the library.
    void (async () => {
      try {
        if (cancelled) return;
        const Hls = (await import("hls.js")).default;
        if (cancelled) return;
        if (!Hls.isSupported()) {
          report("unsupported");
          return;
        }
        if (videoRef.current == null) {
          report("unsupported");
          return;
        }
        report("starting");
        const hls = new Hls({
          autoStartLoad: true,
          debug: false,
          enableWorker: true,
        });
        hlsRef.current = hls;

        hls.on(Hls.Events.MEDIA_ATTACHED, () => hls.loadSource(hlsUrl));
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          networkRetries = 0;
          // Playback is muted (autoplay policy) — fire it, then treat a
          // parsed manifest as "signal present" so the overlay clears even
          // if the browser is slow to dispatch the first `playing` event.
          void video.play().catch(() => {});
          report("playing");
        });
        hls.on(Hls.Events.FRAG_LOADED, () => {
          if (cancelled) return;
          report("playing");
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (cancelled) return;
          if (!data.fatal) return;
          const isManifestError = data.type === Hls.ErrorTypes.NETWORK_ERROR;
          if (isManifestError) {
            // Manifest/segments not there yet — the publisher jumped into the
            // livestream a moment ago. Surface the waiting state and keep
            // retrying on the hls.js reconnect cycle, but only for a bounded
            // number of attempts: a permanently missing or forbidden manifest
            // (403/404, wrong HLS base) must surface as an error.
            if (networkRetries >= MAX_NETWORK_RETRIES) {
              handleFatalError();
              return;
            }
            networkRetries += 1;
            report("waiting-stream");
          } else {
            handleFatalError();
          }
          try {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                // Back off briefly, then try reloading the manifest. This
                // covers the "just started, no segments yet" race.
                const timer = window.setTimeout(() => {
                  if (cancelled || hlsRef.current == null) return;
                  try {
                    hls.startLoad();
                  } catch {}
                }, 1200);
                retryTimers.push(timer);
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                try {
                  hls.recoverMediaError();
                } catch {
                  handleFatalError();
                }
                break;
              default:
                handleFatalError();
                break;
            }
          } catch {
            handleFatalError();
          }
        });

        hls.attachMedia(video);
      } catch {
        handleFatalError();
      }
    })();

    function destroyHls() {
      if (hlsRef.current != null) {
        try {
          hlsRef.current.destroy();
        } catch {}
        hlsRef.current = null;
      }
    }

    return () => {
      cancelled = true;
      for (const timer of retryTimers) window.clearTimeout(timer);
      retryTimers.length = 0;
      destroyHls();
      if (video != null) {
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [hlsUrl, status]);

  if (!hasSource || playerStatus === "unsupported") {
    const copy = STATUS_COPY[playerStatus];
    const isEnded = playerStatus === "ended";
    return (
      <div
        role="status"
        className={`flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-zinc-950 px-6 text-center dark:border-zinc-800 ${className ?? ""}`}
      >
        <span aria-hidden="true" className="text-3xl">
          {isEnded ? "⏹" : "📺"}
        </span>
        <p className="text-sm font-semibold text-white">{copy.title}</p>
        <p className="max-w-md text-xs leading-relaxed text-zinc-400">{copy.description}</p>
        {!isEnded && (
          <span className="mt-1 rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
            HLS · Phase 13
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative aspect-video w-full overflow-hidden rounded-2xl bg-black ${className ?? ""}`}>
      <video
        ref={videoRef}
        controls
        autoPlay
        playsInline
        muted
        onLoadedData={handlePlayable}
        onCanPlay={handlePlayable}
        onPlaying={handlePlayable}
        onWaiting={handleWaiting}
        onError={handleVideoError}
        aria-label="Video livestream"
        className="h-full w-full"
      />
      {playerStatus !== "playing" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm text-white">
          {STATUS_COPY[playerStatus].title}
        </div>
      )}
    </div>
  );
}

/**
 * Memoized player surface. Pin/comment/like socket traffic re-renders the
 * parent room or studio on every event; the memo boundary means those
 * re-renders never re-execute this component's render or touch the HLS
 * lifecycle unless the stream identity, lifecycle status, styling, or observer
 * changes. Socket pin state is not a prop, key, or HLS-effect dependency; the
 * studio passes React's stable state setter as its observer.
 */
export const LivestreamPlayer = memo(
  LivestreamPlayerSurface,
  (prev, next) =>
    prev.livestreamId === next.livestreamId &&
    prev.status === next.status &&
    prev.className === next.className &&
    prev.onStatusChange === next.onStatusChange,
);