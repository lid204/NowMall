"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { adminDashboardApi, type AdminDashboardStats } from "../../../lib/api";
import { errMsg, fmtDate, fmtPrice } from "../../../lib/format";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Skeleton,
  StatCard,
  OrderStatusBadge,
} from "../../../components/ui";

// No dedicated reports API exists. Show a real-stat overview from the existing
// adminDashboardApi.stats() data only; empty-honest EmptyState for anything else.
export default function AdminReportsPage() {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminDashboardApi
      .stats()
      .then((res) => {
        if (cancelled) return;
        setStats(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải dữ liệu báo cáo"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Báo cáo"
        description="Tổng hợp nhanh từ dữ liệu thực của hệ thống. Báo cáo chi tiết sẽ khả dụng khi API báo cáo được cung cấp."
      />

      {loading && stats == null && error == null && (
        <>
          <LoadingState label="Đang tải dữ liệu báo cáo..." />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        </>
      )}

      {error != null && stats == null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      {stats != null && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Người dùng" value={stats.counts.users.toLocaleString("vi-VN")} accent="info" />
            <StatCard label="Seller" value={stats.counts.sellers.toLocaleString("vi-VN")} />
            <StatCard label="Cửa hàng" value={stats.counts.shops.toLocaleString("vi-VN")} />
            <StatCard label="Sản phẩm" value={stats.counts.products.toLocaleString("vi-VN")} />
            <StatCard label="Đơn hàng" value={stats.counts.orders.toLocaleString("vi-VN")} accent="success" />
            <StatCard label="Tồn kho" value={stats.counts.totalInventory.toLocaleString("vi-VN")} />
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng theo trạng thái</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(stats.byStatus).map(([status, count]) => (
                <span
                  key={status}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <OrderStatusBadge status={status} />
                  <span className="font-semibold">{count}</span>
                </span>
              ))}
              {Object.keys(stats.byStatus).length === 0 && (
                <p className="text-sm text-zinc-500">Chưa có dữ liệu trạng thái.</p>
              )}
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng mới nhất</h2>
            {stats.recentOrders.length === 0 ? (
              <div className="mt-2">
                <EmptyState title="Chưa có đơn hàng gần đây" description="Báo cáo chi tiết đơn hàng sẽ khả dụng khi API báo cáo được cung cấp." icon="📊" />
              </div>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-[560px] border-collapse bg-white text-sm dark:bg-zinc-950">
                  <tbody>
                    {stats.recentOrders.slice(0, 8).map((o) => (
                      <tr key={o.id} className="border-b border-zinc-100 last:border-0 dark:border-zinc-900">
                        <td className="px-4 py-2.5 font-mono text-xs font-medium">{o.orderCode}</td>
                        <td className="px-4 py-2.5 text-xs text-zinc-500">{o.shopName ?? "—"}</td>
                        <td className="px-4 py-2.5 text-right text-sm font-semibold">{fmtPrice(o.totalAmount)}</td>
                        <td className="px-4 py-2.5 text-right text-xs text-zinc-500">{fmtDate(o.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <EmptyState
        title="Báo cáo chi tiết sẽ khả dụng khi API báo cáo được cung cấp"
        description="Hiện tại trang chỉ hiển thị tổng hợp nhanh từ dữ liệu thực của API thống kê hệ thống. Không có số liệu nào được tạo giả."
        icon="📊"
      />
    </div>
  );
}
