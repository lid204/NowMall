"use client";

// Phase 10 — Livestream video surface.
//
// Target architecture (Phase 13 delivers the infrastructure):
//   Camera → RTMP ingest → NowMall streaming server → HLS → <video>
//
// Until the streaming server and HLS URL exist, this component renders an
// explicit "chưa sẵn sàng" state. It never fakes a playing video, never
// simulates a viewer count, and never falls back to WebRTC/LiveKit/third-party.
//
// Playback uses the browser's NATIVE HLS support (Safari/iOS). Browsers without
// native HLS need hls.js, which belongs to Phase 13 — here they get an explicit
// unsupported state rather than a silent black box.

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState } from "react";

export type PlayerStatus = "not-configured" | "starting" | "playing" | "error" | "ended" | "unsupported";

const STATUS_COPY: Record<PlayerStatus, { title: string; description: string }> = {
  "not-configured": {
    title: "Chưa có nguồn phát trực tiếp",
    description:
      "NowMall chưa bật streaming server cho phiên này. Kiến trúc dự kiến: Camera → RTMP → Streaming Server → HLS → trình phát.",
  },
  starting: {
    title: "Đang kết nối nguồn phát…",
    description: "Đang tải manifest HLS của phiên livestream.",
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
      "Trình duyệt này không phát được HLS. Hỗ trợ MSE (hls.js) sẽ được tích hợp ở Phase Streaming Infrastructure.",
  },
};

/**
 * HLS manifest URL for a livestream.
 * Returns null until a streaming server is configured — Phase 13 supplies the
 * base URL via NEXT_PUBLIC_HLS_BASE_URL; nothing is invented before that.
 */
export function hlsUrlFor(livestreamId: string): string | null {
  const base = process.env.NEXT_PUBLIC_HLS_BASE_URL;
  if (base == null || base.trim() === "") return null;
  return `${base.replace(/\/$/, "")}/${livestreamId}/index.m3u8`;
}

export function LivestreamPlayer({
  livestreamId,
  status,
  className,
}: {
  livestreamId: string;
  /** Livestream lifecycle status from MySQL (source of truth). */
  status: "SCHEDULED" | "LIVE" | "ENDED";
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>("not-configured");

  const hlsUrl = hlsUrlFor(livestreamId);
  const hasSource = status === "LIVE" && hlsUrl != null;

  useEffect(() => {
    if (status === "ENDED") {
      setPlayerStatus("ended");
      return undefined;
    }
    if (status === "SCHEDULED" || hlsUrl == null) {
      setPlayerStatus("not-configured");
      return undefined;
    }
    const video = videoRef.current;
    if (video == null) return undefined;
    if (video.canPlayType("application/vnd.apple.mpegurl") === "") {
      setPlayerStatus("unsupported");
      return undefined;
    }
    setPlayerStatus("starting");
    video.src = hlsUrl;
    return () => {
      video.removeAttribute("src");
      // load() flushes the pending resource so an aborted stream cannot resume.
      video.load();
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
        onPlaying={() => setPlayerStatus("playing")}
        onWaiting={() => setPlayerStatus("starting")}
        onError={() => setPlayerStatus("error")}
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