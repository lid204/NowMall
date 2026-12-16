"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { memo, use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { catalogApi, livestreamReportsApi, livestreamsApi, type LivestreamReportReason, type Product, type Livestream } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { useLivestream, type ProductPricingUpdate } from "../../../hooks/use-livestream";
import { errMsg } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
  useToast,
} from "../../../components/ui";
import { LivestreamPlayer } from "../../../components/livestream-player";
import { PinnedProductBuy } from "../../../components/pinned-product-buy";

function friendlyLoadError(err: unknown): string {
  const status = (err as { statusCode?: number } | null)?.statusCode;
  if (status === 404) return "Không tìm thấy phòng livestream này (ID không hợp lệ hoặc phiên đã bị xoá).";
  const msg = errMsg(err, "Không tải được livestream");
  if (msg === "Failed to fetch" || msg === "Load failed") return "Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.";
  return msg;
}

function PinnedProductCardSurface({
  livestreamId,
  productId,
  snapshot,
  initialProduct,
  pricing,
  tone,
}: {
  livestreamId: string;
  productId: string;
  snapshot?: Product;
  initialProduct?: Product;
  pricing?: ProductPricingUpdate;
  tone: "default" | "ended";
}) {
  const [product, setProduct] = useState<Product | null>(snapshot ?? initialProduct ?? null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">(
    snapshot != null || initialProduct != null ? "ready" : "idle",
  );
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (snapshot != null) {
      setProduct(snapshot);
      setLoadState("ready");
      return undefined;
    }
    if (initialProduct != null) {
      setProduct(initialProduct);
      setLoadState("ready");
      return undefined;
    }
    let cancelled = false;
    setLoadState("loading");
    void catalogApi
      .productById(productId)
      .then((loaded) => {
        if (!cancelled) {
          setProduct(loaded);
          setLoadState("ready");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProduct(null);
          setLoadState("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialProduct, productId, retry, snapshot]);

  if (loadState === "error") {
    return (
      <Card className="border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">📌 Sản phẩm đang ghim</p>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">Không tải được sản phẩm #{productId.slice(-8)}.</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setRetry((value) => value + 1)}>Thử lại</Button>
      </Card>
    );
  }

  const pricedProduct = product == null || pricing == null ? product : { ...product, ...pricing };
  return <PinnedProductBuy livestreamId={livestreamId} pinnedProduct={pricedProduct} tone={tone} />;
}

/**
 * Memoized pin card. Room-level socket traffic (comments, likes, viewer
 * count, pin add/remove) rerenders the parent on every event; the memo
 * boundary keeps those rerenders from re-running this card's product fetch
 * effect. Pin snapshots arriving as props still update it, which is correct.
 */
const PinnedProductCard = memo(
  PinnedProductCardSurface,
  (prev, next) =>
    prev.livestreamId === next.livestreamId &&
    prev.productId === next.productId &&
    prev.snapshot === next.snapshot &&
    prev.initialProduct === next.initialProduct &&
    prev.pricing === next.pricing &&
    prev.tone === next.tone,
);

export default function LivestreamRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const { push } = useToast();
  const [stream, setStream] = useState<Livestream | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<LivestreamReportReason>("ADULT_OFFENSIVE");
  const [reportDescription, setReportDescription] = useState("");
  const [reporting, setReporting] = useState(false);
  const prevLivePinnedRef = useRef<string | null | undefined>(undefined);
  const live = useLivestream(user != null ? id : null);

  // Fallback pinned product from the initial GET /livestreams/:id payload,
  // so a viewer who enters after a pin still sees it before the socket
  // delivers the join ack (Phase D2).
  useEffect(() => {
    const pid = stream?.products?.find((p) => p.isPinned === true)?.product?.id ?? null;
    setPinnedId(pid);
  }, [stream]);

  // Socket pin/unpin events always win over the fallback snapshot.
  useEffect(() => {
    const prev = prevLivePinnedRef.current;
    prevLivePinnedRef.current = live.pinnedProductId;
    if (prev === live.pinnedProductId) return;
    if (live.pinnedProductId != null) {
      setPinnedId(live.pinnedProductId);
    } else if (prev != null) {
      setPinnedId(null);
    }
  }, [live.pinnedProductId]);

  // Multi-pin: one card per pinned id. Socket snapshots win; missing ids fall
  // back to the initial livestream snapshot, then to a per-card fetch.
  const pinnedIds = live.pinnedProductIds.length > 0 ? live.pinnedProductIds : pinnedId != null ? [pinnedId] : [];

  useEffect(() => {
    setLoading(true);
    livestreamsApi
      .get(id)
      .then((s) => {
        setStream(s);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(friendlyLoadError(err));
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    if (live.status == null) return;
    setStream((previous) =>
      previous == null ? previous : { ...previous, status: live.status! },
    );
  }, [live.status]);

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

  const submitReport = async () => {
    setReporting(true);
    try {
      await livestreamReportsApi.create(id, {
        reason: reportReason,
        description: reportDescription.trim() || undefined,
      });
      push("success", "Đã gửi báo cáo. Đội ngũ quản trị sẽ kiểm tra sớm.");
      setReportOpen(false);
      setReportReason("ADULT_OFFENSIVE");
      setReportDescription("");
    } catch (reason: unknown) {
      push("error", errMsg(reason, "Không thể gửi báo cáo."));
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader
        back={{ href: "/livestreams", label: "Danh sách livestream" }}
        title={stream.title}
        description={`${stream.type === "SUPER" ? "Super Live" : "Livestream shop"} · ${stream.shop?.name ?? "NowMall"} · ${stream.status}`}
        actions={<Badge tone={stream.status === "LIVE" ? "error" : "neutral"}>{stream.status === "LIVE" ? "● LIVE" : stream.status}</Badge>}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <div className="overflow-hidden rounded-[1.75rem] border border-zinc-200/80 bg-zinc-950 p-1 shadow-[0_24px_70px_-35px_rgba(24,24,27,0.55)] dark:border-zinc-800">
            <LivestreamPlayer livestreamId={id} status={stream.status} />
          </div>

          <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border-zinc-200/80 p-4 sm:p-5 dark:border-zinc-800">
            <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
              <span className="mr-2 text-zinc-400">👁</span><span aria-live="polite" className="font-semibold text-zinc-900 dark:text-zinc-100">{live.viewerCount ?? "—"}</span> người xem
            </span>
            <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
              <span className="mr-2 text-rose-500">❤</span><span aria-live="polite" className="font-semibold text-zinc-900 dark:text-zinc-100">{live.likeCount ?? "—"}</span> lượt thích
            </span>
            {user != null && (
              <span className={`ml-auto text-xs ${live.connected ? "text-emerald-600" : "text-zinc-500"}`}>
                {live.connected ? "● Đã kết nối realtime" : "○ Đang kết nối realtime…"}
              </span>
            )}
          </Card>

          {live.error != null && <Alert tone="error">{live.error}</Alert>}
          {user == null && (
            <Alert tone="info">
              Đăng nhập để tham gia bình luận, thích livestream và mua sản phẩm ghim.{" "}
              <Link href="/login" className="font-medium underline">Đăng nhập</Link>
            </Alert>
          )}

          <Card className="rounded-2xl border-zinc-200/80 p-4 sm:p-6 dark:border-zinc-800">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Bình luận <span className="ml-1 text-sm font-normal text-zinc-400">({live.comments.length})</span>
            </h2>
            <ul className="mt-3 max-h-96 space-y-3 overflow-y-auto">
              {live.comments.length === 0 && (
                <li className="text-sm text-zinc-500">Chưa có bình luận. Hãy là người đầu tiên!</li>
              )}
              {live.comments.map((c) => (
                <li
                  key={c.id}
                  className={`rounded-xl border p-3 ${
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
                  <label htmlFor="live-comment" className="sr-only">Bình luận</label>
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
                  <Button onClick={send} disabled={draft.trim() === ""}>Gửi</Button>
                </div>
              </div>
            ) : null}
          </Card>

          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => live.like(id)}
              disabled={user == null}
              className="rounded-full bg-rose-600 text-white hover:bg-rose-700"
            >
              ❤ Thích
            </Button>
            <Button variant="outline" onClick={() => live.unlike(id)} disabled={user == null} className="rounded-full">
              Bỏ thích
            </Button>
            {user == null ? (
              <Link href={`/login?next=${encodeURIComponent(`/livestreams/${id}`)}`} className="inline-flex h-10 items-center rounded-full border border-zinc-300 px-4 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900">
                Báo cáo vi phạm
              </Link>
            ) : (
              <Button variant="outline" onClick={() => setReportOpen(true)} className="rounded-full">
                Báo cáo vi phạm
              </Button>
            )}
          </div>

          {pinnedIds.length > 0 && (
            <section aria-label="Sản phẩm đang ghim" className="space-y-3 lg:sticky lg:top-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-600">Đang giới thiệu</p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">Sản phẩm ghim</h2>
              </div>
              <ul className="max-h-[38rem] space-y-3 overflow-y-auto pr-1">
                {pinnedIds.map((pid) => (
                  <PinnedProductCard
                    key={pid}
                    livestreamId={id}
                    productId={pid}
                    snapshot={live.pinnedProducts[pid]}
                    initialProduct={stream.products?.find((entry) => entry.product.id === pid)?.product}
                    pricing={live.productPricing[pid]}
                    tone={stream.status === "ENDED" ? "ended" : "default"}
                  />
                ))}
              </ul>
            </section>
          )}
          {pinnedIds.length === 0 && stream.status !== "ENDED" && (
            <Card className="border-dashed p-4 lg:sticky lg:top-6">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">📌 Sản phẩm đang ghim</p>
              <p className="mt-1 text-sm text-zinc-500">Chưa ghim sản phẩm. Người điều khiển sẽ ghim khi phiên phát có mặt hàng nổi bật.</p>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={reportOpen}
        onClose={() => {
          if (!reporting) setReportOpen(false);
        }}
        title="Báo cáo vi phạm"
        footer={
          <>
            <Button variant="outline" onClick={() => setReportOpen(false)} disabled={reporting}>Hủy</Button>
            <Button variant="danger" onClick={() => void submitReport()} loading={reporting}>Gửi báo cáo</Button>
          </>
        }
      >
        <fieldset className="space-y-2">
          <legend className="mb-2 font-medium text-zinc-900 dark:text-zinc-100">Lý do báo cáo</legend>
          {([
            ["ADULT_OFFENSIVE", "Nội dung 18+ / Phản cảm"],
            ["HATE_EXTREMISM", "Ngôn từ thù ghét / Cực đoan"],
            ["SCAM_PROHIBITED", "Lừa đảo / Hàng cấm"],
            ["OTHER", "Khác"],
          ] as const).map(([value, label]) => (
            <label key={value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900">
              <input type="radio" name="report-reason" value={value} checked={reportReason === value} onChange={() => setReportReason(value)} className="mt-0.5" />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <Textarea label="Mô tả thêm (tùy chọn)" value={reportDescription} onChange={(event) => setReportDescription(event.target.value)} maxLength={1000} rows={4} className="mt-4" placeholder="Cung cấp chi tiết giúp quản trị viên xác minh nhanh hơn…" />
      </Modal>
    </div>
  );
}
