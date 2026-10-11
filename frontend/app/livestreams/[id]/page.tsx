"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, livestreamsApi, type Product, type Livestream } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { useLivestream } from "../../../hooks/use-livestream";
import { errMsg } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  LinkButton,
  LoadingState,
  PageHeader,
  Skeleton,
} from "../../../components/ui";
import { LivestreamPlayer } from "../../../components/livestream-player";

export default function LivestreamRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const [stream, setStream] = useState<Livestream | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pinnedProduct, setPinnedProduct] = useState<Product | null>(null);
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

  // Resolve pinned product id → real product name (display only).
  useEffect(() => {
    const pid = live.pinnedProductId;
    if (pid == null) {
      setPinnedProduct(null);
      return undefined;
    }
    let cancelled = false;
    void catalogApi
      .productById(pid)
      .then((p) => {
        if (!cancelled) setPinnedProduct(p);
      })
      .catch(() => {
        if (!cancelled) setPinnedProduct(null);
      });
    return () => {
      cancelled = true;
    };
  }, [live.pinnedProductId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải phòng livestream..." />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error != null || stream == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error ?? "Không tìm thấy livestream."} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center">
          <Link href="/livestreams" className="text-sm text-zinc-500 underline hover:text-zinc-900">
            Quay lại danh sách livestream
          </Link>
        </div>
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
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-6">
      <PageHeader
        back={{ href: "/livestreams", label: "Danh sách livestream" }}
        title={stream.title}
        description={`${stream.type === "SUPER" ? "Super Live" : "Livestream shop"} · ${stream.shop?.name ?? "NowMall"} · ${stream.status}`}
        actions={<Badge tone={stream.status === "LIVE" ? "error" : "neutral"}>{stream.status === "LIVE" ? "● LIVE" : stream.status}</Badge>}
      />

      {/* Player — HLS-ready; explicit "chưa sẵn sàng" until Phase 13 streaming server */}
      <LivestreamPlayer livestreamId={id} status={stream.status} />

      {/* Realtime status bar (viewer count is real — from Redis presence) */}
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          👁 <span aria-live="polite">{live.viewerCount ?? "—"}</span> người xem
        </span>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          ❤ <span aria-live="polite">{live.likeCount ?? "—"}</span> lượt thích
        </span>
        {user != null && (
          <span className={`ml-auto text-xs ${live.connected ? "text-emerald-600" : "text-zinc-500"}`}>
            {live.connected ? "● Đã kết nối realtime" : "○ Đang kết nối realtime…"}
          </span>
        )}
      </Card>

      {live.pinnedProductId != null && (
        <Card className="border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                📌 Sản phẩm đang ghim
              </p>
              <p className="mt-1 truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {pinnedProduct != null ? pinnedProduct.name : "Đang tải sản phẩm..."}
              </p>
              {pinnedProduct != null && (
                <p className="text-sm font-semibold text-rose-600">
                  {Number(pinnedProduct.price).toLocaleString("vi-VN")} ₫
                </p>
              )}
            </div>
            {pinnedProduct != null && (
              <LinkButton href={`/products/${pinnedProduct.id}`} variant="outline" size="sm">
                Xem sản phẩm
              </LinkButton>
            )}
          </div>
        </Card>
      )}

      {live.error != null && <Alert tone="error">{live.error}</Alert>}
      {user == null && (
        <Alert tone="info">
          Đăng nhập để tham gia bình luận, thích livestream và mua sản phẩm ghim.{" "}
          <Link href="/login" className="font-medium underline">
            Đăng nhập
          </Link>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => live.like(id)}
          disabled={user == null}
          className="bg-rose-600 text-white hover:bg-rose-700"
        >
          ❤ Thích
        </Button>
        <Button variant="outline" onClick={() => live.unlike(id)} disabled={user == null}>
          Bỏ thích
        </Button>
      </div>

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Bình luận ({live.comments.length})
        </h2>
        <ul className="mt-3 max-h-96 space-y-3 overflow-y-auto">
          {live.comments.length === 0 && (
            <li className="text-sm text-zinc-500">Chưa có bình luận. Hãy là người đầu tiên!</li>
          )}
          {live.comments.map((c) => (
            <li
              key={c.id}
              className={`rounded-lg border p-3 ${
                replyTo === c.id
                  ? "border-zinc-400 bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900"
                  : "border-zinc-200 dark:border-zinc-800"
              }`}
            >
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {c.user?.fullName ?? c.userId}
              </p>
              <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{c.content}</p>
              {user != null && (
                <button
                  type="button"
                  onClick={() => setReplyTo(c.id)}
                  className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-900"
                >
                  Trả lời
                </button>
              )}
            </li>
          ))}
        </ul>

        {user != null ? (
          <div className="mt-4 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
            {replyTo != null && (
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Đang trả lời một bình luận</span>
                <button type="button" onClick={() => setReplyTo(null)} className="underline">
                  Hủy trả lời
                </button>
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="live-comment" className="sr-only">
                Bình luận
              </label>
              <Input
                id="live-comment"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") send();
                }}
                placeholder={replyTo != null ? "Trả lời bình luận…" : "Bình luận (1–500 ký tự)…"}
                maxLength={500}
                className="flex-1"
              />
              <Button onClick={send} disabled={draft.trim() === ""}>
                Gửi
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
