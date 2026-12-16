"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ordersApi, returnsApi, type Order } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { useUserSocket, type OrderUpdatedEvent } from "../../../lib/user-socket";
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
  Textarea,
} from "../../../components/ui";

// Full delivery state machine (spec): PREPARING → PACKED → SHIPPING → ARRIVED → DELIVERED → COMPLETED
const FLOW = ["PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "COMPLETED"] as const;

type NotificationNavigateDetail = { link?: string; notificationId?: string };

function notificationTargetsOrder(detail: NotificationNavigateDetail, orderId: string): boolean {
  if (detail.link == null) return false;
  try {
    const path = detail.link.split("?")[0]?.split("#")[0] ?? "";
    return path === `/orders/${orderId}`;
  } catch {
    return false;
  }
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
  const socket = useUserSocket();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [completeMsg, setCompleteMsg] = useState<string | null>(null);

  // return state
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState("");
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [returnMsg, setReturnMsg] = useState<string | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const loadSequence = useRef(0);

  const loadOrder = useCallback(async (silent = false) => {
    if (user == null) return;
    const sequence = ++loadSequence.current;
    if (!silent) setLoading(true);
    try {
      const next = await ordersApi.get(id);
      if (sequence !== loadSequence.current) return;
      setOrder(next);
      setError(null);
    } catch (err: unknown) {
      if (sequence !== loadSequence.current) return;
      setError(errMsg(err, "Lỗi tải đơn hàng"));
    } finally {
      if (sequence === loadSequence.current && !silent) setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    void loadOrder();
  }, [authLoading, loadOrder, router, user]);

  useEffect(() => {
    if (socket == null) return undefined;
    const onOrderUpdated = (event: OrderUpdatedEvent) => {
      if (event.orderId === id) void loadOrder(true);
    };
    socket.on("order:updated", onOrderUpdated);
    return () => {
      socket.off("order:updated", onOrderUpdated);
    };
  }, [id, loadOrder, socket]);

  useEffect(() => {
    const onNotificationNavigate = (event: Event) => {
      const detail = (event as CustomEvent<NotificationNavigateDetail>).detail ?? {};
      if (notificationTargetsOrder(detail, id)) void loadOrder(true);
    };
    window.addEventListener("notification:navigate", onNotificationNavigate);
    return () => window.removeEventListener("notification:navigate", onNotificationNavigate);
  }, [id, loadOrder]);

  useEffect(() => {
    if (order == null) return;
    setReturnItems((current) => {
      let changed = false;
      const next = { ...current };
      for (const item of order.items ?? []) {
        const selected = next[item.id];
        if (selected != null && selected > item.returnableQuantity) {
          next[item.id] = item.returnableQuantity;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [order]);

  const openReturnForm = () => {
    if (order == null) return;
    const returnableItems = (order.items ?? []).filter((item) => item.returnableQuantity > 0);
    const singleItem = returnableItems.length === 1;
    setReturnItems(Object.fromEntries(
      returnableItems.map((item) => [item.id, singleItem ? Math.min(1, item.returnableQuantity) : 0]),
    ));
    setReturnMsg(null);
    setShowReturnForm(true);
  };

  const handleCancel = async () => {
    setConfirmCancel(false);
    setBusy(true);
    setError(null);
    try {
      await ordersApi.cancel(id);
      await loadOrder(true);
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
      await ordersApi.complete(id);
      await loadOrder(true);
      setCompleteMsg("Đã xác nhận nhận hàng. Cảm ơn bạn!");
    } catch (err: unknown) {
      setCompleteMsg(errMsg(err, "Xác nhận nhận hàng thất bại"));
    } finally {
      setBusy(false);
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
      await loadOrder(true);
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

  const policy = order.returnPolicy;
  const canReturn = policy?.canCreateReturn === true;
  const canComplete = policy?.canComplete === true;
  const returnBlockedReason = policy?.createReturnReason
    ?? "Hiện tại đơn hàng chưa thể yêu cầu trả hàng.";
  const completeBlockedReason = policy?.completeReason
    ?? "Hiện tại đơn hàng chưa thể hoàn tất.";

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader
        back={{ href: "/orders", label: "Danh sách đơn hàng" }}
        title={order.orderCode}
        description={`Shop: ${order.shop?.name ?? order.shopId} · Đặt lúc ${fmtDateTime(order.createdAt)}`}
        actions={<OrderStatusBadge status={order.status} />}
      />

      {error != null && <Alert tone="error">{error}</Alert>}

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tiến trình giao hàng</h2>
        <div className="mt-3">
          <StatusTimeline order={order} />
        </div>
      </Card>

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Sản phẩm</h2>
        <ul className="mt-3 space-y-3">
          {(order.items ?? []).map((item) => (
            <li key={item.id} className="border-t border-zinc-100 pt-3 first:border-0 first:pt-0 dark:border-zinc-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.productName}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Đã mua {item.quantity} · Đã trả {item.returnedQuantity} · Còn có thể trả {item.returnableQuantity}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {fmtPrice(item.subtotal)}
                </p>
              </div>

              {/* return qty selector */}
              {canReturn && showReturnForm && item.returnableQuantity > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-zinc-500">Số lượng trả (tối đa {item.returnableQuantity}):</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Giảm số lượng trả ${item.productName}`}
                      onClick={() => setReturnItems((current) => ({
                        ...current,
                        [item.id]: Math.max(0, (current[item.id] ?? 0) - 1),
                      }))}
                      className="h-7 w-7 rounded-full border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      aria-label={`Số lượng trả ${item.productName}`}
                      min={1}
                      max={item.returnableQuantity}
                      value={(returnItems[item.id] ?? 0) > 0 ? returnItems[item.id] : ""}
                      placeholder="0"
                      onFocus={() => setReturnItems((current) => ({
                        ...current,
                        [item.id]: current[item.id] === 0
                          ? Math.min(1, item.returnableQuantity)
                          : (current[item.id] ?? Math.min(1, item.returnableQuantity)),
                      }))}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setReturnItems((current) => ({
                          ...current,
                          [item.id]: event.target.value === ""
                            ? 0
                            : Math.max(1, Math.min(item.returnableQuantity, Number.isFinite(value) ? value : 1)),
                        }));
                      }}
                      className="h-7 w-16 rounded-lg border border-zinc-300 bg-white px-2 text-center dark:border-zinc-700 dark:bg-zinc-950"
                    />
                    <button
                      type="button"
                      aria-label={`Tăng số lượng trả ${item.productName}`}
                      onClick={() => setReturnItems((current) => {
                        const selected = current[item.id] ?? 0;
                        return {
                          ...current,
                          [item.id]: selected === 0
                            ? Math.min(1, item.returnableQuantity)
                            : Math.min(item.returnableQuantity, selected + 1),
                        };
                      })}
                      className="h-7 w-7 rounded-full border border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
              {showReturnForm && item.returnableQuantity === 0 && (
                <p className="mt-3 text-xs text-zinc-400">Sản phẩm này không còn số lượng có thể trả.</p>
              )}
            </li>
          ))}
        </ul>
      </Card>

      {/* return form */}
      {order.status === "DELIVERED" && (
        <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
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
          {!canReturn ? (
            <Alert tone="warning" className="mt-3">
              {returnBlockedReason}
            </Alert>
          ) : !showReturnForm ? (
            <Button variant="outline" className="mt-3" onClick={openReturnForm}>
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

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="flex justify-between text-sm">
          <span className="text-zinc-500">Tổng tiền</span>
          <span className="text-lg font-bold text-rose-600">{fmtPrice(order.totalAmount)}</span>
        </div>
        <p className="mt-1 text-right text-xs text-zinc-400">
          Thanh toán online qua {order.payment?.paymentMethod ?? "VNPAY"}
        </p>
      </Card>

      {(order.statusHistory ?? []).length > 0 && (
        <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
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
        <Card className={`rounded-3xl border-emerald-200 bg-emerald-50/60 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] dark:border-emerald-800 dark:bg-emerald-950/30 ${canComplete ? "" : "opacity-50 pointer-events-none"}`}>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Đã nhận được hàng?</h2>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            Xác nhận để hoàn tất đơn. Sau khi hoàn tất, yêu cầu trả hàng sẽ không thể tạo.
          </p>
          {!canComplete && (
            <p className="mt-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {completeBlockedReason}
            </p>
          )}
          <Button
            className="mt-3"
            loading={busy}
            disabled={!canComplete}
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
