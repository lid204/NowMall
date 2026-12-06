"use client";

// Phase 13 — owner ingest settings panel (OBS → RTMP).
//
// Shared by Seller Live and Admin Super Live studios. Shows the publish
// endpoint, per-session stream name and the HLS playback URL. The stream key
// is rendered ONLY here (owner-only API) with a copy button; it never appears
// in comments, socket events, logs or the public playback URL.

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { streamingApi } from "../lib/api";
import { errMsg } from "../lib/format";
import { Alert, Button, Card } from "./ui";

type Ingest = {
  livestreamId: string;
  streamName: string;
  streamKey: string;
  rtmpUrl: string;
  playbackUrl: string;
  configured: boolean;
};

export function IngestPanel({ livestreamId, livestreamStatus }: { livestreamId: string; livestreamStatus?: "SCHEDULED" | "LIVE" | "ENDED" }) {
  const [ingest, setIngest] = useState<Ingest | null>(null);
  const [status, setStatus] = useState<{ configured: boolean; publishAuth: boolean } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setShowKey(false);
    setCopied(null);
    setIngest(null);
    setError(null);
    let cancelled = false;
    void streamingApi
      .getStatus()
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    void streamingApi
      .getIngest(livestreamId)
      .then((g) => {
        if (!cancelled) setIngest(g);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errMsg(err, "Không tải được thông tin phát sóng"));
      });
    return () => {
      cancelled = true;
    };
  }, [livestreamId]);

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied((c) => (c === label ? null : c)), 2000);
    } catch {
      setCopied(null);
    }
  };

  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">⚙️ Cài đặt phát sóng (OBS)</h3>

      {status != null && !status.publishAuth && (
        <div className="mt-3">
          <Alert tone="info">
            Streaming server chưa bật xác thực publish — chế độ dev, chưa production-ready. Xem báo cáo Phase 13.
          </Alert>
        </div>
      )}

      {error != null && ingest == null && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {ingest == null && error == null && (
        <p className="mt-2 text-xs text-zinc-500">Đang tải thông tin phát sóng…</p>
      )}

      {ingest != null && (
        <dl className="mt-3 space-y-2 text-xs">
          <Row
            label="RTMP Server"
            value={ingest.rtmpUrl === "" ? "(chưa cấu hình RTMP_PUBLIC_INGEST_BASE)" : ingest.rtmpUrl}
            copyLabel={ingest.rtmpUrl === "" ? null : "RTMP"}
            onCopy={copy}
            copied={copied}
          />
          <Row
            label="Stream Name (dán nguyên văn, kèm ?key=)"
            value={ingest.streamName}
            copyLabel="Stream Name"
            onCopy={copy}
            copied={copied}
          />
          <div>
            <dt className="font-medium text-zinc-500">Stream Key (bí mật, không chia sẻ)</dt>
            <dd className="mt-1 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg bg-zinc-100 px-2 py-1.5 font-mono text-[11px] dark:bg-zinc-900">
                {showKey ? ingest.streamKey : "••••••••••••••••••••••••••••"}
              </code>
              <Button variant="outline" size="sm" onClick={() => setShowKey((v) => !v)}>
                {showKey ? "Ẩn" : "Hiện"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copy("Stream Key", ingest.streamKey)}
              >
                {copied === "Stream Key" ? "Đã copy" : "Copy"}
              </Button>
            </dd>
          </div>
          <Row
            label="URL phát lại (HLS)"
            value={ingest.playbackUrl}
            copyLabel="HLS"
            onCopy={copy}
            copied={copied}
          />
        </dl>
      )}

      <div className="mt-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-50">Kết nối OBS theo 3 bước</p>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
          <li>
            OBS → Settings → Stream: chọn Service <strong>Custom…</strong>, dán <strong>RTMP Server</strong>.
          </li>
          <li>
            Dán toàn bộ <strong>Stream Name</strong> (gồm cả phần <code>?key=…</code>) vào ô Stream Key / Custom Stream Key.
          </li>
          <li>
            {livestreamStatus === "LIVE"
              ? "Bấm “Bắt đầu phát” (Start Streaming) trong OBS."
              : "Chờ livestream chuyển sang Đang phát, rồi bấm “Bắt đầu phát” (Start Streaming) trong OBS."}
          </li>
        </ol>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
        Stream Key là bí mật của riêng phiên này — không chia sẻ, không gửi cho khách. URL phát lại (HLS) là địa chỉ công khai,
        không chứa key.
      </p>
    </Card>
  );
}

function Row({
  label,
  value,
  copyLabel,
  onCopy,
  copied,
}: {
  label: string;
  value: string;
  copyLabel: string | null;
  onCopy: (label: string, value: string) => void;
  copied: string | null;
}) {
  return (
    <div>
      <dt className="font-medium text-zinc-500">{label}</dt>
      <dd className="mt-1 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-zinc-100 px-2 py-1.5 font-mono text-[11px] dark:bg-zinc-900">
          {value}
        </code>
        {copyLabel != null && (
          <Button variant="outline" size="sm" onClick={() => void onCopy(copyLabel, value)}>
            {copied === copyLabel ? "Đã copy" : "Copy"}
          </Button>
        )}
      </dd>
    </div>
  );
}