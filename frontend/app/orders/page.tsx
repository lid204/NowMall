"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ordersApi, type Order, type Paged } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { errMsg, fmtDate, fmtPrice } from "../../lib/format";
import {
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  OrderStatusBadge,
  PageHeader,
  Pagination,
  Skeleton,
  Tabs,
} from "../../components/ui";

// Business-domain tabs (per spec): Chờ xử lý maps to PREPARING+PACKED; Đang giao to SHIPPING+ARRIVED.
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

export default function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<Paged<Order> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("all");
  const [page, setPage] = useState(1);

  // Reset page when tab changes
  useEffect(() => setPage(1), [tab]);

  const statuses = TAB_TO_STATUSES[tab];

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    // API filters by single status; fetch w/out status for grouped tabs and filter client-side.
    // Single-status case (delivered/cancelled) uses the API filter directly.
    const fetchPage = statuses != null && statuses.length === 1
      ? ordersApi.list({ status: statuses[0], page, limit: 10 })
      : ordersApi.list({ page, limit: 20 });
    void fetchPage
      .then((o) => {
        if (cancelled) return;
        if (statuses != null && statuses.length > 1) {
          const filtered = o.data.filter((ord) => statuses.includes(ord.status));
          const total = filtered.length;
          const totalPages = Math.max(1, Math.ceil(total / 10));
          const start = (page - 1) * 10;
          setOrders({
            data: filtered.slice(start, start + 10),
            meta: { page, limit: 10, total, totalPages },
          });
        } else if (statuses != null && statuses.length === 1) {
          setOrders(o);
        } else {
          setOrders(o);
        }
        setLoading(false);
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
  }, [authLoading, user, router, statuses, page, tab]);

  const tabItems = useMemo(
    () => TAB_ORDER.map((k) => ({ key: k, label: TAB_LABELS[k] })),
    [],
  );

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải đơn hàng..." />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (user == null) return null;

  const emptyForTab =
    orders != null && orders.data.length === 0 ? (
      <EmptyState
        title={tab === "all" ? "Chưa có đơn hàng nào" : `Không có đơn hàng ${TAB_LABELS[tab].toLowerCase()}`}
        description={
          tab === "all"
            ? "Đặt hàng qua VNPAY — đơn hàng thanh toán thành công sẽ xuất hiện tại đây."
            : "Các đơn hàng có trạng thái này sẽ xuất hiện tại đây."
        }
        icon="📦"
        action={<LinkButton href="/products">Tiếp tục mua sắm</LinkButton>}
      />
    ) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader title="Đơn hàng của tôi" description="Theo dõi trạng thái đơn hàng thanh toán online qua VNPAY." />

      <Tabs items={tabItems} active={tab} onChange={(k: string) => setTab(k as TabKey)} />

      {error != null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      {emptyForTab}

      {orders != null && orders.data.length > 0 && (
        <>
          <ul className="space-y-3">
            {orders.data.map((o) => (
              <li
                key={o.id}
                className="rounded-3xl border border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] transition duration-200 hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-[0_24px_60px_-32px_rgba(15,23,42,0.32)] dark:border-zinc-800 dark:bg-zinc-950/90 dark:hover:border-zinc-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">{o.orderCode}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      Shop: {o.shop?.name ?? o.shopId} · {fmtDate(o.createdAt)}
                    </p>
                  </div>
                  <OrderStatusBadge status={o.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                  <p className="text-sm font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</p>
                  <Link href={`/orders/${o.id}`} className="rounded-full bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
                    Xem chi tiết
                  </Link>
                </div>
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
    </div>
  );
}
