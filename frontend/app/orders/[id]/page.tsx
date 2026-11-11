"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ordersApi, returnsApi, reviewsApi, type Order } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { ORDER_STATUS_LABELS, errMsg, fmtDateTime, fmtPrice, statusLabel } from "../../../lib/format";
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  LinkButton,
  LoadingState,
  OrderStatusBadge,
  PageHeader,
  Skeleton,
  Stars,
  Textarea,
} from "../../../components/ui";

// Full delivery state machine (spec): PREPARING → PACKED → SHIPPING → ARRIVED → DELIVERED → COMPLETED
const FLOW = ["PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "COMPLETED"] as const;

// Return window: 3 days from delivery (server enforces the same rule).
const RETURN_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

function isWithinReturnWindow(order: Order): boolean {
  const source = order.deliveredAt ?? order.updatedAt;
  if (source == null) return false;
  const t = new Date(source).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= RETURN_WINDOW_MS;
}

function StatusTimeline({ order }: { order: Order }) {
  if (order.status === "CANCELLED") {
    return (
      <Alert tone="error">
        <p className="font-medium">Đơn hàng đã hủy</p>
        <p className="text-xs">Xem lịch sử trạng thái bên dưới để biết thời điểm hủy.</p>
      </Alert>
    );
  }
  const idx = FLOW.indexOf(order.status as (typeof FLOW)[number]);
  if (idx < 0) return null;
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Tiến trình giao hàng">
      {FLOW.map((s, i) => {
        const done = i <= idx;
        return (
          <li
            key={s}
            className={`flex-1 min-w-28 rounded-lg border px-3 py-2 text-xs ${
              done
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-zinc-200 text-zinc-400 dark:border-zinc-800"
            }`}
          >
            <span aria-hidden="true">{done ? "●" : "○"} </span>
            {statusLabel(ORDER_STATUS_LABELS, s)}
          </li>
        );
      })}
    </ol>
  );
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [completeMsg, setCompleteMsg] = useState<string | null>(null);

  // review state (per-order-item) — only for DELIVERED orders
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [contents, setContents] = useState<Record<string, string>>({});
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState<Record<string, boolean>>({});
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});

  // return state
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState("");
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [returnMsg, setReturnMsg] = useState<string | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [showReturnForm, setShowReturnForm] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void ordersApi
      .get(id)
      .then((o) => {
        if (!cancelled) {
          setOrder(o);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi tải đơn hàng"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router, id]);

  const handleCancel = async () => {
    setConfirmCancel(false);
    setBusy(true);
    setError(null);
    try {
      const updated = await ordersApi.cancel(id);
      setOrder(updated);
    } catch (err: unknown) {
      setError(errMsg(err, "Hủy đơn thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    setConfirmComplete(false);
    setBusy(true);
    setCompleteMsg(null);
    setError(null);
    try {
      const updated = await ordersApi.complete(id);
      setOrder(updated);
      setCompleteMsg("Đã xác nhận nhận hàng. Cảm ơn bạn!");
    } catch (err: unknown) {
      setCompleteMsg(errMsg(err, "Xác nhận nhận hàng thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (orderItemId: string, productId: string) => {
    const rating = ratings[orderItemId] ?? 5;
    const content = contents[orderItemId]?.trim() || undefined;
    setReviewBusy((p) => ({ ...p, [orderItemId]: true }));
    setReviewMsg(null);
    try {
      await reviewsApi.create({ productId, orderItemId, rating, content });
      setReviewed((p) => ({ ...p, [orderItemId]: true }));
      setReviewMsg("Đã gửi đánh giá.");
    } catch (err: unknown) {
      setReviewMsg(errMsg(err, "Gửi đánh giá thất bại"));
    } finally {
      setReviewBusy((p) => ({ ...p, [orderItemId]: false }));
    }
  };

  const handleReturn = async () => {
    if (order == null) return;
    const items = Object.entries(returnItems)
      .filter(([, qty]) => qty > 0)
      .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
    if (items.length === 0) {
      setReturnMsg("Vui lòng chọn ít nhất một sản phẩm để trả hàng.");
      return;
    }
    if (!returnReason.trim()) {
      setReturnMsg("Vui lòng nhập lý do trả hàng.");
      return;
    }
    const urls = evidenceUrls.map((u) => u.trim()).filter((u) => u.length > 0);
    if (urls.length > 5) {
      setReturnMsg("Tối đa 5 liên kết minh chứng.");
      return;
    }
    for (const u of urls) {
      try {
        const parsed = new URL(u);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("bad protocol");
        }
      } catch {
        setReturnMsg(`Liên kết minh chứng không hợp lệ: ${u}`);
        return;
      }
    }
    setReturnBusy(true);
    setReturnMsg(null);
    try {
      await returnsApi.create({
        orderId: order.id,
        items,
        reason: returnReason.trim(),
        ...(urls.length > 0 ? { evidenceUrls: urls } : {}),
      });
      setReturnMsg("Đã tạo yêu cầu trả hàng. Theo dõi tại Trả hàng của tôi.");
      setShowReturnForm(false);
      setReturnItems({});
      setReturnReason("");
      setEvidenceUrls([]);
    } catch (err: unknown) {
      setReturnMsg(errMsg(err, "Tạo yêu cầu trả hàng thất bại"));
    } finally {
      setReturnBusy(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải đơn hàng..." />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (user == null) return null;
  if (error != null && order == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center">
          <Link href="/orders" className="text-sm underline hover:text-zinc-900">
            Quay lại danh sách đơn hàng
          </Link>
        </div>
      </div>
    );
  }
  if (order == null) return null;

  const canReview = order.status === "DELIVERED" || order.status === "COMPLETED";
  const canReturn = order.status === "DELIVERED" && isWithinReturnWindow(order);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        back={{ href: "/orders", label: "Danh sách đơn hàng" }}
        title={order.orderCode}
        description={`Shop: ${order.shop?.name ?? order.shopId} · Đặt lúc ${fmtDateTime(order.createdAt)}`}
        actions={<OrderStatusBadge status={order.status} />}
      />

      {error != null && <Alert tone="error">{error}</Alert>}

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tiến trình giao hàng</h2>
        <div className="mt-3">
          <StatusTimeline order={order} />
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Sản phẩm</h2>
        <ul className="mt-3 space-y-3">
          {(order.items ?? []).map((item) => (
            <li key={item.id} className="border-t border-zinc-100 pt-3 first:border-0 first:pt-0 dark:border-zinc-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.productName}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {fmtPrice(item.unitPrice)} × {item.quantity}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {fmtPrice(item.subtotal)}
                </p>
              </div>

              {/* inline review form */}
              {canReview && !reviewed[item.id] && (
                <div className="mt-3 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                  <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Đánh giá sản phẩm này</p>
                  <div className="mt-2">
                    <Stars
                      value={ratings[item.id] ?? 5}
                      onChange={(s) => setRatings((p) => ({ ...p, [item.id]: s }))}
                    />
                  </div>
                  <Textarea
                    value={contents[item.id] ?? ""}
                    onChange={(e) => setContents((p) => ({ ...p, [item.id]: e.target.value }))}
                    placeholder="Nhận xét của bạn (không bắt buộc)"
                    rows={2}
                    maxLength={2000}
                    className="mt-2"
                  />
                  <Button
                    size="sm"
                    loading={reviewBusy[item.id]}
                    className="mt-2"
                    onClick={() => void handleReview(item.id, item.productId)}
                  >
                    Gửi đánh giá
                  </Button>
                </div>
              )}
              {reviewed[item.id] && (
                <p className="mt-2 text-xs text-emerald-600">✓ Đã đánh giá. Cảm ơn bạn!</p>
              )}

              {/* return qty selector */}
              {canReturn && showReturnForm && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-zinc-500">Số lượng trả:</span>
                  {Array.from({ length: item.quantity + 1 }, (_, n) => n).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setReturnItems((p) => ({ ...p, [item.id]: n }))}
                      className={`h-7 min-w-7 rounded-full border px-2 ${
                        (returnItems[item.id] ?? 0) === n
                          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                          : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {reviewMsg != null && (
        <Alert tone={reviewMsg.startsWith("Đã") ? "success" : "error"}>{reviewMsg}</Alert>
      )}

      {/* return form */}
      {canReturn && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Trả hàng</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Chọn số lượng trả từng sản phẩm ở mục Sản phẩm, sau đó nhập lý do và gửi.
              </p>
            </div>
            <LinkButton href="/returns/me" variant="ghost" size="sm">
              Lịch sử trả hàng →
            </LinkButton>
          </div>
          {!showReturnForm ? (
            <Button variant="outline" className="mt-3" onClick={() => setShowReturnForm(true)}>
              Yêu cầu trả hàng
            </Button>
          ) : (
            <div className="mt-3 space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
              <Textarea
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Lý do trả hàng (ví dụ: hàng lỗi, giao sai...)"
                rows={3}
                maxLength={500}
                label="Lý do trả hàng"
              />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Minh chứng (không bắt buộc)
                  </p>
                  {evidenceUrls.length < 5 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEvidenceUrls((prev) => [...prev, ""])}
                    >
                      + Thêm liên kết
                    </Button>
                  )}
                </div>
                {evidenceUrls.length === 0 ? (
                  <p className="text-xs text-zinc-500">Có thể thêm tối đa 5 URL ảnh hoặc video minh chứng.</p>
                ) : (
                  evidenceUrls.map((url, index) => (
                    <div key={index} className="flex gap-2">
                      <input
                        type="url"
                        value={url}
                        onChange={(e) =>
                          setEvidenceUrls((prev) => prev.map((value, i) => (i === index ? e.target.value : value)))
                        }
                        placeholder={`https://... (minh chứng ${index + 1})`}
                        className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEvidenceUrls((prev) => prev.filter((_, i) => i !== index))}
                        aria-label={`Xóa minh chứng ${index + 1}`}
                      >
                        Xóa
                      </Button>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <Button loading={returnBusy} onClick={() => void handleReturn()}>
                  Gửi yêu cầu
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setShowReturnForm(false);
                    setReturnItems({});
                    setReturnMsg(null);
                    setEvidenceUrls([]);
                  }}
                >
                  Hủy
                </Button>
              </div>
              {returnMsg != null && <p className="text-sm text-zinc-700 dark:text-zinc-300">{returnMsg}</p>}
            </div>
          )}
          {returnMsg != null && !showReturnForm && (
            <Alert tone={returnMsg.startsWith("Đã") ? "success" : "error"} className="mt-3">
              {returnMsg}
            </Alert>
          )}
        </Card>
      )}

      <Card className="p-4">
        <div className="flex justify-between text-sm">
          <span className="text-zinc-500">Tổng tiền</span>
          <span className="text-lg font-bold text-rose-600">{fmtPrice(order.totalAmount)}</span>
        </div>
        <p className="mt-1 text-right text-xs text-zinc-400">Thanh toán online qua VNPAY</p>
      </Card>

      {(order.statusHistory ?? []).length > 0 && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Lịch sử trạng thái</h2>
          <ol className="mt-3 space-y-3 border-l border-zinc-200 pl-4 dark:border-zinc-800">
            {(order.statusHistory ?? []).map((h) => (
              <li key={h.id} className="relative text-sm">
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-zinc-400"
                />
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  {h.fromStatus != null
                    ? `${statusLabel(ORDER_STATUS_LABELS, h.fromStatus)} → ${statusLabel(ORDER_STATUS_LABELS, h.toStatus)}`
                    : `Tạo đơn · ${statusLabel(ORDER_STATUS_LABELS, h.toStatus)}`}
                </span>
                <span className="ml-2 text-xs text-zinc-500">{fmtDateTime(h.createdAt)}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {order.status === "PREPARING" && (
        <div>
          <Button variant="danger" disabled={busy} onClick={() => setConfirmCancel(true)}>
            Hủy đơn hàng
          </Button>
        </div>
      )}

      {order.status === "DELIVERED" && (
        <Card className="border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Đã nhận được hàng?</h2>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            Xác nhận để hoàn tất đơn. Sau khi hoàn tất, yêu cầu trả hàng sẽ không thể tạo.
          </p>
          <Button
            className="mt-3"
            loading={busy}
            onClick={() => setConfirmComplete(true)}
          >
            Đã nhận được hàng — Hoàn tất đơn
          </Button>
        </Card>
      )}

      {completeMsg != null && (
        <Alert tone={completeMsg.startsWith("Đã") ? "success" : "error"}>{completeMsg}</Alert>
      )}

      <ConfirmDialog
        open={confirmCancel}
        title="Hủy đơn hàng?"
        message="Bạn có chắc muốn hủy đơn hàng này? Hành động không thể hoàn tác."
        confirmLabel="Hủy đơn"
        danger
        loading={busy}
        onConfirm={() => void handleCancel()}
        onCancel={() => setConfirmCancel(false)}
      />

      <ConfirmDialog
        open={confirmComplete}
        title="Xác nhận đã nhận được hàng?"
        message="Đơn sẽ chuyển sang trạng thái Hoàn tất và không thể yêu cầu trả hàng sau đó."
        confirmLabel="Hoàn tất đơn"
        loading={busy}
        onConfirm={() => void handleComplete()}
        onCancel={() => setConfirmComplete(false)}
      />
    </div>
  );
}
