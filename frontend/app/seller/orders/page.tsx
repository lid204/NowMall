"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { paymentsApi, sellerOrdersApi, type Order, type OrderStatus, type Paged } from "../../../lib/api";
import { estimatedDeliveryMinDate, localDateEndOfDayIso, toLocalDateInputValue } from "../../../lib/date-input";
import { errMsg, fmtDateTime, fmtPrice, ORDER_STATUS_LABELS, statusLabel } from "../../../lib/format";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  OrderStatusBadge,
  PageHeader,
  Pagination,
  Skeleton,
  Tabs,
  useToast,
} from "../../../components/ui";

// Business-domain tabs: Chờ xử lý = PREPARING+PACKED, Đang giao = SHIPPING+ARRIVED.
type TabKey = "all" | "pending" | "shipping" | "delivered" | "cancelled";

const TAB_LABELS: Record<TabKey, string> = {
  all: "Tất cả",
  pending: "Chờ xử lý",
  shipping: "Đang giao",
  delivered: "Đã giao",
  cancelled: "Đã hủy",
};

const TAB_ORDER: TabKey[] = ["all", "pending", "shipping", "delivered", "cancelled"];

// null = API không lọc theo tab (lọc phía client); chuỗi = dùng status filter của API.
const TAB_TO_STATUSES: Record<TabKey, string[] | null> = {
  all: null,
  pending: ["PREPARING", "PACKED"],
  shipping: ["SHIPPING", "ARRIVED"],
  delivered: ["DELIVERED"],
  cancelled: ["CANCELLED"],
};

// Chuỗi máy trạng thái giao hàng: PREPARING → PACKED → SHIPPING → ARRIVED → DELIVERED.
const NEXT_STATUS: Record<string, OrderStatus[]> = {
  PREPARING: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPING"],
  SHIPPING: ["ARRIVED"],
  ARRIVED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const PAGE_SIZE = 10;
const GROUP_FETCH_LIMIT = 100; // tab gộp nhiều status: tải 1 lần rồi lọc client-side

function SellerOrdersContent() {
  const searchParams = useSearchParams();
  const orderIdFromQuery = searchParams.get("orderId");
  const { push } = useToast();
  const [orders, setOrders] = useState<Paged<Order> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("all");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Order | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const autoOpenedOrderId = useRef<string | null>(null);

  // Thông tin vận chuyển nhập tay kèm theo chuyển trạng thái sang SHIPPING.
  const [trackingOpenFor, setTrackingOpenFor] = useState<string | null>(null);
  const [tracking, setTracking] = useState({ carrierName: "", trackingCode: "", estimatedDelivery: "" });

  const trackingSource =
    trackingOpenFor == null
      ? null
      : detailId === trackingOpenFor
        ? detail
        : orders?.data.find((o) => o.id === trackingOpenFor) ?? null;
  const trackingMinDate = estimatedDeliveryMinDate(
    (trackingSource as (Order & { packedAt?: string | null }) | null)?.packedAt,
  );

  const statuses = TAB_TO_STATUSES[tab];

  useEffect(() => {
    setPage(1);
  }, [tab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const fetchOrders = async (): Promise<Paged<Order>> => {
      const useApiStatus = statuses != null && statuses.length === 1;
      if (useApiStatus) {
        // Tab khớp đúng 1 status → dùng filter của API, phân trang phía server.
        return sellerOrdersApi.list({ status: statuses[0], page, limit: PAGE_SIZE });
      }
      if (statuses == null) {
        // Tab "Tất cả" → không gửi status, phân trang phía server.
        return sellerOrdersApi.list({ page, limit: PAGE_SIZE });
      }
      // Tab gộp nhiều status (API chỉ lọc theo 1 status) → tải dữ liệu rồi lọc client-side.
      const res = await sellerOrdersApi.list({ page: 1, limit: GROUP_FETCH_LIMIT });
      const filtered = res.data.filter((o) => statuses.includes(o.status));
      const start = (page - 1) * PAGE_SIZE;
      return {
        data: filtered.slice(start, start + PAGE_SIZE),
        meta: {
          page,
          limit: PAGE_SIZE,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)),
        },
      };
    };

    void fetchOrders()
      .then((o) => {
        if (cancelled) return;
        setOrders(o);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không tải được đơn hàng."));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, statuses, page, reloadKey]);

  const tabItems = useMemo(() => TAB_ORDER.map((k) => ({ key: k, label: TAB_LABELS[k] })), []);

  const openDetail = useCallback(async (id: string) => {
    setDetailId(id);
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const d = await sellerOrdersApi.get(id);
      setDetail(d);
      setTracking({
        carrierName: d.carrierName ?? "",
        trackingCode: d.trackingCode ?? "",
        estimatedDelivery: toLocalDateInputValue(d.estimatedDelivery),
      });
    } catch (err: unknown) {
      setDetailError(errMsg(err, "Không tải được chi tiết đơn hàng."));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Deep link from notifications: /seller/orders?orderId=... opens the detail modal.
  useEffect(() => {
    const id = orderIdFromQuery?.trim();
    if (loading || orders == null || id == null || id === "" || autoOpenedOrderId.current === id) return;
    autoOpenedOrderId.current = id;
    void openDetail(id);
  }, [loading, orders, orderIdFromQuery, openDetail]);

  const devActivateEscrow = async () => {
    if (detail == null) return;
    setBusyId(detail.id);
    try {
      if (detail.payment?.status === "SUCCESS") {
        // Historical SUCCESS order: repair only this seller-owned order's
        // missing finance ledger / escrow hold, idempotently.
        const updated = await sellerOrdersApi.devResyncEscrow(detail.id);
        if (updated.escrowCreditedNow === true) {
          push("success", "Đã ghi nhận tiền giam (escrow) vào ví. Xem thẻ “Đang giam (escrow)” trong Ví bán hàng.");
        } else if (updated.escrowStatus === "HELD") {
          push("info", "Tiền giam cho đơn này đã được ghi nhận trước đó — không ghi thêm.");
        } else if (updated.escrowStatus === "LEGACY_CREDITED") {
          push("info", "Đơn hàng cũ (trước escrow): tiền đã nằm trong Số dư khả dụng của ví.");
        } else {
          push("info", "Không có thay đổi — tiền giam chưa được ghi nhận, vui lòng thử lại.");
        }
      } else {
        // PENDING (or unknown) payment: finalize through the payment flow so
        // status SUCCESS, order creation, finance and escrow commit together.
        await paymentsApi.devFinalize(detail.payment?.id || detail.id);
        push("success", "Đã duyệt thanh toán và ghi nhận tiền giam (escrow) cho đơn hàng.");
      }
      await openDetail(detail.id);
      setReloadKey((v) => v + 1);
    } catch (err: unknown) {
      push("error", errMsg(err, "Duyệt/kích hoạt giam tiền thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  const updateStatus = async (id: string, next: OrderStatus) => {
    if (next === "SHIPPING" && trackingOpenFor !== id) {
      const source = detailId === id ? detail : orders?.data.find((o) => o.id === id) ?? null;
      setTracking({
        carrierName: source?.carrierName ?? "",
        trackingCode: source?.trackingCode ?? "",
        estimatedDelivery: toLocalDateInputValue(source?.estimatedDelivery),
      });
      setTrackingOpenFor(id);
      return;
    }
    if (next === "SHIPPING" && (tracking.carrierName.trim() === "" || tracking.trackingCode.trim() === "")) {
      push("error", "Vui lòng nhập đơn vị vận chuyển và mã vận đơn.");
      return;
    }
    let estimatedDeliveryIso: string | undefined;
    if (next === "SHIPPING" && tracking.estimatedDelivery !== "") {
      try {
        estimatedDeliveryIso = localDateEndOfDayIso(tracking.estimatedDelivery);
      } catch {
        push("error", "Ngày giao dự kiến không hợp lệ.");
        return;
      }
    }
    setBusyId(id);
    try {
      const trackingPayload = next === "SHIPPING"
        ? {
            carrierName: tracking.carrierName.trim(),
            trackingCode: tracking.trackingCode.trim(),
            ...(estimatedDeliveryIso != null ? { estimatedDelivery: estimatedDeliveryIso } : {}),
          }
        : undefined;
      const updated = await sellerOrdersApi.updateStatus(id, next, trackingPayload);
      push("success", `Đã chuyển đơn sang "${statusLabel(ORDER_STATUS_LABELS, next)}".`);
      setTrackingOpenFor(null);
      setOrders((prev) =>
        prev == null ? prev : { ...prev, data: prev.data.map((o) => (o.id === id ? updated : o)) },
      );
      if (detailId === id) setDetail(updated);
      // Làm mới danh sách: đơn có thể rời khỏi tab hiện tại sau khi đổi trạng thái.
      setReloadKey((v) => v + 1);
    } catch (err: unknown) {
      push("error", errMsg(err, "Cập nhật trạng thái thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Đơn hàng của shop"
        description="Theo dõi và cập nhật quy trình giao hàng: Chờ xử lý → Đã đóng gói → Đang giao → Đã đến nơi → Đã giao."
      />

      <Tabs items={tabItems} active={tab} onChange={(k) => setTab(k as TabKey)} />

      {error != null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      {loading && orders == null && (
        <>
          <LoadingState label="Đang tải đơn hàng..." />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </>
      )}

      {loading && orders != null && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {!loading && orders != null && orders.data.length === 0 && error == null && (
        <EmptyState
          title={tab === "all" ? "Chưa có đơn hàng nào" : `Không có đơn hàng ${TAB_LABELS[tab].toLowerCase()}`}
          description="Đơn hàng của shop sẽ xuất hiện tại đây sau khi khách thanh toán thành công."
          icon="🧾"
        />
      )}

      {!loading && orders != null && orders.data.length > 0 && (
        <>
          <ul className="space-y-3">
            {orders.data.map((o) => (
              <li key={o.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">{o.orderCode}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        Khách: {o.user?.fullName ?? o.userId} · {fmtDateTime(o.createdAt)}
                      </p>
                    </div>
                    <OrderStatusBadge status={o.status} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                    <p className="text-sm font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => void openDetail(o.id)}>
                        Chi tiết
                      </Button>
                      {(NEXT_STATUS[o.status] ?? []).map((next) =>
                        next === "CANCELLED" ? (
                          <Button
                            key={next}
                            variant="danger"
                            size="sm"
                            disabled={busyId === o.id}
                            onClick={() => void updateStatus(o.id, next)}
                          >
                            Hủy đơn
                          </Button>
                        ) : (
                          <Button
                            key={next}
                            variant="primary"
                            size="sm"
                            loading={busyId === o.id}
                            onClick={() => void updateStatus(o.id, next)}
                          >
                            {statusLabel(ORDER_STATUS_LABELS, next)} →
                          </Button>
                        ),
                      )}
                    </div>
                  </div>

                  {trackingOpenFor === o.id && o.status === "PACKED" && (
                    <div className="mt-3 grid gap-3 rounded-lg bg-zinc-50 p-3 sm:grid-cols-3 dark:bg-zinc-900">
                      <Input
                        label="Đơn vị vận chuyển"
                        placeholder="Ví dụ: GHTK"
                        value={tracking.carrierName}
                        onChange={(e) => setTracking((v) => ({ ...v, carrierName: e.target.value }))}
                        required
                      />
                      <Input
                        label="Mã vận đơn"
                        value={tracking.trackingCode}
                        onChange={(e) => setTracking((v) => ({ ...v, trackingCode: e.target.value }))}
                        required
                      />
                      <Input
                        label="Ngày giao dự kiến"
                        type="date"
                        min={trackingMinDate}
                        value={tracking.estimatedDelivery}
                        onChange={(e) => setTracking((v) => ({ ...v, estimatedDelivery: e.target.value }))}
                      />
                      <div className="flex gap-2 sm:col-span-3">
                        <Button size="sm" loading={busyId === o.id} onClick={() => void updateStatus(o.id, "SHIPPING")}>Xác nhận giao hàng</Button>
                        <Button size="sm" variant="outline" onClick={() => setTrackingOpenFor(null)}>Hủy</Button>
                      </div>
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>

          <Pagination
            page={orders.meta.page}
            totalPages={orders.meta.totalPages}
            total={orders.meta.total}
            onChange={setPage}
            unitLabel="đơn hàng"
          />
        </>
      )}

      {/* Detail modal */}
      <Modal
        open={detailId != null}
        onClose={() => {
          setDetailId(null);
          setDetail(null);
          setDetailError(null);
        }}
        title="Chi tiết đơn hàng"
        footer={
          detail != null ? (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={busyId === detail.id}
                onClick={() => setDetailId(null)}
              >
                Đóng
              </Button>
              {[
                "PENDING",
                "PREPARING",
                "PROCESSING",
                "CHỜ XỬ LÝ",
              ].includes(String(detail?.status || "").toUpperCase()) && (
                <Button
                  className="bg-purple-600 hover:bg-purple-700 text-white font-medium px-4 py-2 rounded-lg"
                  size="sm"
                  loading={busyId === detail.id}
                  onClick={() => void devActivateEscrow()}
                >
                  [Dev] Duyệt / Kích hoạt giam tiền
                </Button>
              )}
              {(NEXT_STATUS[detail.status] ?? []).map((next) =>
                next === "CANCELLED" ? (
                  <Button
                    key={next}
                    variant="danger"
                    size="sm"
                    disabled={busyId === detail.id}
                    onClick={() => void updateStatus(detail.id, next)}
                  >
                    Hủy đơn
                  </Button>
                ) : (
                  <Button
                    key={next}
                    size="sm"
                    loading={busyId === detail.id}
                    onClick={() => void updateStatus(detail.id, next)}
                  >
                    {statusLabel(ORDER_STATUS_LABELS, next)} →
                  </Button>
                ),
              )}
            </>
          ) : undefined
        }
      >
        {detailLoading && <LoadingState label="Đang tải chi tiết..." />}
        {!detailLoading && detailError != null && <ErrorState message={detailError} />}
        {!detailLoading && detail != null && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold">{detail.orderCode}</span>
              <OrderStatusBadge status={detail.status} />
            </div>
            <p className="text-xs text-zinc-500">
              Khách: {detail.user?.fullName ?? detail.user?.email ?? detail.userId} · {fmtDateTime(detail.createdAt)}
            </p>

            {detail.payment != null && (
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
                <p className="font-medium text-zinc-900 dark:text-zinc-100">
                  Thanh toán online qua {detail.payment.paymentMethod}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  {fmtPrice(detail.payment.amount)} · {fmtDateTime(detail.payment.createdAt)} · Trạng thái: {detail.payment.status}
                </p>
              </div>
            )}

            {detail.carrierName != null && detail.trackingCode != null && (
              <div className="rounded-lg bg-sky-50 p-3 text-sm text-sky-800 dark:bg-sky-950/30 dark:text-sky-200">
                <p><span className="font-medium">Vận chuyển:</span> {detail.carrierName}</p>
                <p><span className="font-medium">Mã vận đơn:</span> {detail.trackingCode}</p>
                {detail.estimatedDelivery != null && (
                  <p><span className="font-medium">Giao dự kiến:</span> {fmtDateTime(detail.estimatedDelivery)}</p>
                )}
              </div>
            )}

            {trackingOpenFor === detail.id && detail.status === "PACKED" && (
              <div className="grid gap-3 rounded-lg border border-zinc-200 p-3 sm:grid-cols-3 dark:border-zinc-800">
                <Input label="Đơn vị vận chuyển" value={tracking.carrierName} onChange={(e) => setTracking((v) => ({ ...v, carrierName: e.target.value }))} required />
                <Input label="Mã vận đơn" value={tracking.trackingCode} onChange={(e) => setTracking((v) => ({ ...v, trackingCode: e.target.value }))} required />
                <Input label="Ngày giao dự kiến" type="date" min={trackingMinDate} value={tracking.estimatedDelivery} onChange={(e) => setTracking((v) => ({ ...v, estimatedDelivery: e.target.value }))} />
                <div className="flex gap-2 sm:col-span-3">
                  <Button size="sm" loading={busyId === detail.id} onClick={() => void updateStatus(detail.id, "SHIPPING")}>Xác nhận giao hàng</Button>
                  <Button size="sm" variant="outline" onClick={() => setTrackingOpenFor(null)}>Hủy</Button>
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Sản phẩm</h3>
              <ul className="space-y-2">
                {(detail.items ?? []).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-900">
                    <span className="min-w-0">
                      {item.productName} <span className="text-zinc-500">× {item.quantity}</span>
                    </span>
                    <span className="shrink-0 font-medium">{fmtPrice(item.subtotal)}</span>
                  </li>
                ))}
                {(detail.items ?? []).length === 0 && (
                  <li className="text-sm text-zinc-500">Không có thông tin sản phẩm.</li>
                )}
              </ul>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-sm dark:border-zinc-900">
              <span className="text-zinc-500">Tổng cộng</span>
              <span className="font-semibold text-rose-600">{fmtPrice(detail.totalAmount)}</span>
            </div>

            {detail.statusHistory != null && detail.statusHistory.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Lịch sử trạng thái</h3>
                <ol className="space-y-1 text-sm">
                  {detail.statusHistory.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2 text-zinc-600 dark:text-zinc-400">
                      <span>
                        {h.fromStatus != null
                          ? `${statusLabel(ORDER_STATUS_LABELS, h.fromStatus)} → `
                          : ""}
                        {statusLabel(ORDER_STATUS_LABELS, h.toStatus)}
                      </span>
                      <span className="shrink-0 text-xs text-zinc-400">{fmtDateTime(h.createdAt)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function SellerOrdersPage() {
  return (
    <Suspense fallback={<LoadingState label="Đang tải đơn hàng..." />}>
      <SellerOrdersContent />
    </Suspense>
  );
}
