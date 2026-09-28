"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { livestreamsApi, type Livestream } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { useLivestream } from "../../../hooks/use-livestream";

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function LivestreamRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const [stream, setStream] = useState<Livestream | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const live = useLivestream(user != null ? id : null);

  useEffect(() => {
    setLoading(true);
    livestreamsApi
      .get(id)
      .then((s) => {
        setStream(s);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(errMsg(err, "Không tải được livestream"));
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    if (user != null) {
      live.join(id);
      return () => live.leave(id);
    }
    return undefined;
    // Join once per room; the hook keeps the socket across drafts.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [id, user]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-zinc-500">Đang tải…</p>
      </div>
    );
  }
  if (error != null || stream == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-red-600">{error ?? "Không tìm thấy livestream."}</p>
        <Link href="/livestreams" className="mt-4 inline-block text-sm underline">
          Quay lại danh sách
        </Link>
      </div>
    );
  }

  const send = () => {
    const content = draft.trim();
    if (content === "") return;
    if (replyTo != null) live.sendReply(id, content, replyTo);
    else live.sendComment(id, content);
    setDraft("");
    setReplyTo(null);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">{stream.title}</h1>
      <p className="mt-1 text-sm text-zinc-500">
        {stream.type} · {stream.status} · 👁{" "}
        {live.viewerCount ?? "—"} · ❤ {live.likeCount ?? "—"}
      </p>
      {live.pinnedProductId != null && (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          📌 Sản phẩm đang ghim: {live.pinnedProductId}
        </p>
      )}
      {live.error != null && <p className="mt-2 text-sm text-red-600">{live.error}</p>}
      {!live.connected && user != null && (
        <p className="mt-2 text-sm text-zinc-500">Đang kết nối realtime…</p>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => live.like(id)}
          className="rounded-md bg-rose-600 px-4 py-1.5 text-sm font-medium text-white"
        >
          ❤ Thích
        </button>
        <button
          type="button"
          onClick={() => live.unlike(id)}
          className="rounded-md border border-zinc-300 px-4 py-1.5 text-sm"
        >
          Bỏ thích
        </button>
      </div>

      <ul className="mt-6 space-y-3">
        {live.comments.map((c) => (
          <li key={c.id} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <p className="text-sm font-medium">{c.user?.fullName ?? c.userId}</p>
            <p className="mt-1 text-sm">{c.content}</p>
            <button
              type="button"
              onClick={() => setReplyTo(c.id)}
              className="mt-1 text-xs text-zinc-500 underline"
            >
              Trả lời
            </button>
          </li>
        ))}
      </ul>

      {user != null ? (
        <div className="mt-4 flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send();
            }}
            placeholder={replyTo != null ? "Trả lời bình luận…" : "Bình luận (1–500 ký tự)…"}
            maxLength={500}
            className="flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-sm"
          />
          <button
            type="button"
            onClick={send}
            className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white"
          >
            Gửi
          </button>
        </div>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">
          <Link href="/login" className="underline">
            Đăng nhập
          </Link>{" "}
          để bình luận.
        </p>
      )}
      {replyTo != null && (
        <button
          type="button"
          onClick={() => setReplyTo(null)}
          className="mt-2 text-xs text-zinc-500 underline"
        >
          Hủy trả lời
        </button>
      )}
    </div>
  );
}
