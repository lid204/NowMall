"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import Link from "next/link";
import { adminDashboardApi, type AdminDashboardStats } from "../../../lib/api";
import { errMsg, fmtDate, fmtPrice } from "../../../lib/format";
import {
  Alert,
  Card,
  EmptyState,
  ErrorState,
  OrderStatusBadge,
  PageHeader,
  Skeleton,
  StatCard,
  TD,
  TH,
} from "../../../components/ui";

const STATUS_ORDER = ["PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "CANCELLED"] as const;

function StatGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-24" />
      ))}
    </div>
  );
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminDashboardApi.stats();
      setData(res);
    } catch (err: unknown) {
      setError(errMsg(err, "Không thể tải tổng quan hệ thống"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminDashboardApi
      .stats()
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải tổng quan hệ thống"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading && data == null) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <PageHeader title="Dashboard" description="Tổng quan vận hành toàn sàn NowMall." />
        <StatGridSkeleton />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error != null && data == null) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <PageHeader title="Dashboard" description="Tổng quan vận hành toàn sàn NowMall." />
        <ErrorState message={error} onRetry={() => void fetchData()} />
      </div>
    );
  }

  if (data == null) return null;

  const maxStatus = Math.max(1, ...STATUS_ORDER.map((k) => data.byStatus[k] ?? 0));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Dashboard"
        description="Số liệu thực từ hệ thống — không ước tính, không dữ liệu giả."
        actions={
          <>
            <Link
              href="/admin/orders"
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300"
            >
              Đơn hàng
            </Link>
            <Link
              href="/admin/finance"
              className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Tài chính
            </Link>
          </>
        }
      />

      {error != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* KPI grid — real counts only */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Người dùng" value={data.counts.users.toLocaleString("vi-VN")} sub="Toàn sàn" />
        <StatCard label="Seller" value={data.counts.sellers.toLocaleString("vi-VN")} />
        <StatCard label="Cửa hàng" value={data.counts.shops.toLocaleString("vi-VN")} accent="info" />
        <StatCard label="Sản phẩm" value={data.counts.products.toLocaleString("vi-VN")} />
        <StatCard label="Đơn hàng" value={data.counts.orders.toLocaleString("vi-VN")} accent="success" />
        <StatCard label="Tồn kho (tổng SL)" value={data.counts.totalInventory.toLocaleString("vi-VN")} sub="Số lượng tồn" />
      </section>

      {/* Orders by status — proportional bars from real byStatus */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng theo trạng thái</h2>
          <span className="text-xs text-zinc-500">PREPARING → DELIVERED</span>
        </div>
        <div className="mt-4 space-y-2.5">
          {STATUS_ORDER.map((k) => {
            const v = data.byStatus[k] ?? 0;
            const pct = Math.round((v / maxStatus) * 100);
            return (
              <div key={k} className="flex items-center gap-3">
                <span className="w-24 shrink-0 text-xs font-medium text-zinc-600 dark:text-zinc-400">{k}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-zinc-900 transition-all dark:bg-zinc-100"
                    style={{ width: `${pct}%` }}
                    aria-hidden
                  />
                </div>
                <span className="w-10 text-right text-xs font-semibold text-zinc-900 dark:text-zinc-100">{v}</span>
                <span className="hidden sm:inline-flex">
                  <OrderStatusBadge status={k} />
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-zinc-400">Thanh tỉ lệ dựa trên trạng thái có số lượng lớn nhất — dữ liệu thực từ API.</p>
      </Card>

      {/* Recent orders */}
      <section>
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng mới nhất</h2>
        {data.recentOrders.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="Chưa có đơn hàng gần đây" description="Đơn hàng mới sẽ xuất hiện tại đây sau khi khách thanh toán thành công." icon="📦" />
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-[640px] border-collapse bg-white text-sm dark:bg-zinc-950">
              <thead>
                <tr>
                  <TH>Mã đơn</TH>
                  <TH>Cửa hàng</TH>
                  <TH>Trạng thái</TH>
                  <TH className="text-right">Tổng tiền</TH>
                  <TH>Ngày tạo</TH>
                </tr>
              </thead>
              <tbody>
                {data.recentOrders.map((o) => (
                  <tr key={o.id}>
                    <TD className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">{o.orderCode}</TD>
                    <TD>{o.shopName ?? "—"}</TD>
                    <TD>
                      <OrderStatusBadge status={o.status} />
                    </TD>
                    <TD className="text-right font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</TD>
                    <TD className="text-xs text-zinc-500">{fmtDate(o.createdAt)}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
