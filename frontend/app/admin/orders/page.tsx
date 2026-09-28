"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useMemo, useState } from "react";
import { adminOrdersApi, type Order, type Paged } from "../../../lib/api";
import { errMsg, fmtDateTime, fmtPrice, ORDER_STATUS_LABELS } from "../../../lib/format";
import {
  Alert,
  Card,
  EmptyState,
  Input,
  LoadingState,
  OrderStatusBadge,
  PageHeader,
  Pagination,
  Skeleton,
  Table,
  TD,
  TH,
  Tabs,
} from "../../../components/ui";

type TabKey = "all" | "pending" | "shipping" | "delivered" | "cancelled";

const TAB_LABELS: Record<TabKey, string> = {
  all: "Tất cả",
  pending: "Chờ xử lý",
  shipping: "Đang giao",
  delivered: "Đã giao",
  cancelled: "Đã hủy",
};

const TAB_TO_STATUSES: Record<TabKey, string[] | null> = {
  all: null,
  pending: ["PREPARING", "PACKED"],
  shipping: ["SHIPPING", "ARRIVED"],
  delivered: ["DELIVERED"],
  cancelled: ["CANCELLED"],
};

const TAB_ORDER: TabKey[] = ["all", "pending", "shipping", "delivered", "cancelled"];
const LIMIT = 20;

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Paged<Order> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("all");
  const [page, setPage] = useState(1);
  const [shopId, setShopId] = useState("");
  const [shopInput, setShopInput] = useState("");

  const statuses = TAB_TO_STATUSES[tab];

  useEffect(() => {
    setPage(1);
  }, [tab, shopId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const single = statuses != null && statuses.length === 1 ? statuses[0] : undefined;
    void adminOrdersApi
      .list({ status: single, shopId: shopId || undefined, page, limit: LIMIT })
      .then((o) => {
        if (cancelled) return;
        if (statuses != null && statuses.length > 1) {
          const filtered = o.data.filter((ord) => statuses.includes(ord.status));
          setOrders({
            data: filtered,
            meta: { page, limit: LIMIT, total: o.meta.total, totalPages: Math.max(1, Math.ceil(o.meta.total / LIMIT)) },
          });
        } else {
          setOrders(o);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải danh sách đơn hàng"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statuses, page, shopId]);

  const tabItems = useMemo(() => TAB_ORDER.map((k) => ({ key: k, label: TAB_LABELS[k] })), []);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Đơn hàng"
        description="Theo dõi đơn hàng toàn sàn. Lọc theo nhóm trạng thái hoặc mã cửa hàng."
      />

      <Tabs items={tabItems} active={tab} onChange={(k: string) => setTab(k as TabKey)} />

      <Card className="p-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setShopId(shopInput.trim());
          }}
        >
          <div className="min-w-48 flex-1">
            <Input
              label="Lọc theo mã cửa hàng"
              placeholder="shopId (để trống = tất cả)"
              value={shopInput}
              onChange={(e) => setShopInput(e.target.value)}
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Áp dụng
          </button>
          {shopId !== "" && (
            <button
              type="button"
              onClick={() => {
                setShopId("");
                setShopInput("");
              }}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Xóa
            </button>
          )}
        </form>
      </Card>

      {error != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          <span>{error}</span>
          <button
            type="button"
            className="ml-3 underline"
            onClick={() => {
              setError(null);
              setPage((p) => p);
            }}
          >
            Thử lại
          </button>
        </Alert>
      )}

      {loading ? (
        <>
          <LoadingState label="Đang tải đơn hàng..." />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </>
      ) : orders == null || orders.data.length === 0 ? (
        <EmptyState
          title={tab === "all" ? "Chưa có đơn hàng nào" : `Không có đơn hàng ${TAB_LABELS[tab].toLowerCase()}`}
          description="Các đơn hàng thanh toán thành công sẽ xuất hiện tại đây."
          icon="📦"
        />
      ) : (
        <>
          <p className="text-sm text-zinc-500">
            {orders.meta.total.toLocaleString("vi-VN")} đơn hàng · trang {orders.meta.page} / {orders.meta.totalPages}
          </p>

          {/* Mobile cards */}
          <div className="space-y-3 xl:hidden">
            {orders.data.map((o) => (
              <Card key={o.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">{o.orderCode}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {o.shop?.name ?? o.shopId} · {fmtDateTime(o.createdAt)}
                    </p>
                    <p className="text-xs text-zinc-500">Khách: {o.user?.email ?? o.userId}</p>
                  </div>
                  <OrderStatusBadge status={o.status} />
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-900">
                  <p className="text-sm font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</p>
                  <span className="text-xs text-zinc-400">
                    {ORDER_STATUS_LABELS[o.status] ?? o.status} · {o.items?.length ?? "—"} món
                  </span>
                </div>
              </Card>
            ))}
          </div>

          <Table className="hidden xl:block">
            <thead>
              <tr>
                <TH>Mã đơn</TH>
                <TH>Cửa hàng</TH>
                <TH>Khách hàng</TH>
                <TH className="text-right">Tổng tiền</TH>
                <TH>Trạng thái</TH>
                <TH>Ngày tạo</TH>
              </tr>
            </thead>
            <tbody>
              {orders.data.map((o) => (
                <tr key={o.id}>
                  <TD className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">{o.orderCode}</TD>
                  <TD>{o.shop?.name ?? o.shopId}</TD>
                  <TD className="text-xs text-zinc-500">{o.user?.email ?? o.userId}</TD>
                  <TD className="text-right font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</TD>
                  <TD>
                    <OrderStatusBadge status={o.status} />
                  </TD>
                  <TD className="text-xs text-zinc-500">{fmtDateTime(o.createdAt)}</TD>
                </tr>
              ))}
            </tbody>
          </Table>

          <Pagination
            page={orders.meta.page}
            totalPages={orders.meta.totalPages}
            total={orders.meta.total}
            onChange={setPage}
            unitLabel="đơn hàng"
          />
        </>
      )}

      {error != null && orders != null && orders.data.length > 0 && <span className="sr-only">{error}</span>}
    </div>
  );
}
