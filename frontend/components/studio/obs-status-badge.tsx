"use client";

import type { PlayerStatus } from "../livestream-player";

export function ObsStatusBadge({
  livestreamStatus,
  playerStatus,
}: {
  livestreamStatus: "SCHEDULED" | "LIVE" | "ENDED";
  playerStatus: PlayerStatus;
}) {
  if (livestreamStatus === "ENDED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
        <span aria-hidden>⚪</span> Đã kết thúc
      </span>
    );
  }
  if (livestreamStatus === "SCHEDULED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
        <span aria-hidden>⚪</span> Chưa phát
      </span>
    );
  }
  if (playerStatus === "playing") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
        <span aria-hidden className="h-2 w-2 rounded-full bg-emerald-500" /> OBS đang phát
      </span>
    );
  }
  if (playerStatus === "error" || playerStatus === "unsupported") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
        <span aria-hidden>🔴</span> Lỗi nguồn phát
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
      <span aria-hidden className="h-2 w-2 rounded-full bg-amber-500" /> Chờ OBS — chưa có tín hiệu
    </span>
  );
}
