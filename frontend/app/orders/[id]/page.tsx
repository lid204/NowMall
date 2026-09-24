"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ordersApi, returnsApi, reviewsApi, type Order } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

function fmtDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString("vi-VN");
  } catch {
    return dateStr;
  }
}

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // review state (per-order-item) — only for DELIVERED orders
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [contents, setContents] = useState<Record<string, string>>({});
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState<Record<string, boolean>>({});
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});

  // return state
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState("");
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
    if (!confirm("Bạn có chắc muốn hủy đơn hàng này?")) return;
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
    setReturnBusy(true);
    setReturnMsg(null);
    try {
      await returnsApi.create({ orderId: order.id, items, reason: returnReason.trim() });
      setReturnMsg("Đã tạo yêu cầu trả hàng.");
      setShowReturnForm(false);
      setReturnItems({});
      setReturnReason("");
    } catch (err: unknown) {
      setReturnMsg(errMsg(err, "Tạo yêu cầu trả hàng thất bại"));
    } finally {
      setReturnBusy(false);
    }
  };

  if (authLoading || loading) {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải đơn hàng...</div>;
  }
  if (user == null) return null;
  if (error != null && order == null) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <p className="text-sm text-rose-600">{error}</p>
        <Link href="/orders" className="mt-3 inline-block text-sm underline">
          Quay lại danh sách
        </Link>
      </div>
    );
  }
  if (order == null) return null;

  const canReview = order.status === "DELIVERED";
  const canReturn = order.status === "DELIVERED" || order.status === "ARRIVED";

  return (
    <div className="mx-auto max-w-3xl p-6">
      <Link href="/orders" className="text-sm text-zinc-500 underline">
        ← Quay lại danh sách
      </Link>
      <h1 className="mt-2 text-xl font-semibold">{order.orderCode}</h1>
      <p className="text-xs text-zinc-500">
        Shop: {order.shop?.name ?? order.shopId} · Đặt lúc: {fmtDate(order.createdAt)}
      </p>
      <p className="mt-1 text-sm">
        Trạng thái: <span className="font-semibold">{order.status}</span>
      </p>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}

      <h2 className="mt-6 font-medium">Sản phẩm</h2>
      <ul className="mt-2 space-y-2">
        {(order.items ?? []).map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-3 rounded-lg border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-950"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{item.productName}</p>
                <p className="text-xs text-zinc-500">
                  {fmtPrice(item.unitPrice)} × {item.quantity}
                </p>
              </div>
              <p className="shrink-0 font-semibold">{fmtPrice(item.subtotal)}</p>
            </div>

            {/* inline review form */}
            {canReview && !reviewed[item.id] && (
              <div className="rounded-md bg-zinc-50 p-3 dark:bg-zinc-900">
                <p className="text-xs font-medium">Đánh giá sản phẩm này</p>
                <div className="mt-2 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRatings((p) => ({ ...p, [item.id]: s }))}
                      className={`text-lg ${
                        (ratings[item.id] ?? 5) >= s ? "text-amber-500" : "text-zinc-300 dark:text-zinc-700"
                      }`}
                      aria-label={`${s} sao`}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <textarea
                  value={contents[item.id] ?? ""}
                  onChange={(e) => setContents((p) => ({ ...p, [item.id]: e.target.value }))}
                  placeholder="Nhận xét của bạn (không bắt buộc)"
                  rows={2}
                  maxLength={2000}
                  className="mt-2 w-full rounded-md border border-zinc-300 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
                />
                <button
                  type="button"
                  disabled={reviewBusy[item.id]}
                  onClick={() => void handleReview(item.id, item.productId)}
                  className="mt-2 rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {reviewBusy[item.id] ? "Đang gửi..." : "Gửi đánh giá"}
                </button>
              </div>
            )}
            {reviewed[item.id] && (
              <p className="text-xs text-emerald-600">Đã đánh giá. Cảm ơn bạn!</p>
            )}

            {/* return qty selector */}
            {canReturn && showReturnForm && (
              <div className="flex items-center gap-2 text-xs">
                <span>Số lượng trả:</span>
                {[0, 1, 2, 3].filter((n) => n <= item.quantity).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReturnItems((p) => ({ ...p, [item.id]: n }))}
                    className={`rounded-full border px-2 py-0.5 ${
                      (returnItems[item.id] ?? 0) === n
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                        : "border-zinc-300"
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

      {reviewMsg != null && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{reviewMsg}</p>}

      {/* return form */}
      {canReturn && (
        <div className="mt-6">
          {!showReturnForm ? (
            <button
              type="button"
              onClick={() => setShowReturnForm(true)}
              className="rounded-full border border-amber-500 px-5 py-1.5 text-sm font-medium text-amber-600"
            >
              Yêu cầu trả hàng
            </button>
          ) : (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
              <h3 className="font-medium">Yêu cầu trả hàng</h3>
              <p className="mt-1 text-xs text-zinc-500">
                Chọn số lượng trả cho từng sản phẩm ở trên, sau đó nhập lý do và gửi.
              </p>
              <textarea
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Lý do trả hàng (ví dụ: hàng lỗi, giao sai...)"
                rows={3}
                maxLength={500}
                className="mt-3 w-full rounded-md border border-zinc-300 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-800"
              />
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={returnBusy}
                  onClick={() => void handleReturn()}
                  className="rounded-full bg-amber-600 px-5 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {returnBusy ? "Đang gửi..." : "Gửi yêu cầu"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowReturnForm(false);
                    setReturnItems({});
                    setReturnMsg(null);
                  }}
                  className="rounded-full border px-5 py-1.5 text-sm"
                >
                  Hủy
                </button>
              </div>
              {returnMsg != null && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{returnMsg}</p>}
            </div>
          )}
          {returnMsg != null && !showReturnForm && (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{returnMsg}</p>
          )}
        </div>
      )}

      <div className="mt-4 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex justify-between text-sm">
          <span>Tổng tiền</span>
          <span className="text-lg font-bold text-rose-600">{fmtPrice(order.totalAmount)}</span>
        </div>
      </div>

      {(order.statusHistory ?? []).length > 0 && (
        <>
          <h2 className="mt-6 font-medium">Lịch sử trạng thái</h2>
          <ol className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
            {(order.statusHistory ?? []).map((h) => (
              <li key={h.id}>
                {h.fromStatus ?? "null"} → {h.toStatus} · {fmtDate(h.createdAt)}
              </li>
            ))}
          </ol>
        </>
      )}

      {order.status === "PREPARING" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleCancel()}
          className="mt-6 rounded-full border border-rose-500 px-5 py-1.5 text-sm font-medium text-rose-600 disabled:opacity-40"
        >
          Hủy đơn hàng
        </button>
      )}
    </div>
  );
}
