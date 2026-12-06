"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react";
import { sellerDashboardApi, type SellerDashboardResponse } from "../../../lib/api";
import { errMsg, fmtDateTime, fmtNumber, ORDER_STATUS_LABELS, statusLabel } from "../../../lib/format";
import { DailyOrderChart, StatusBarChart } from "../../../components/seller-charts";
import {
  Card,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
  Skeleton,
  StatCard,
} from "../../../components/ui";

const STATUS_ORDER = ["PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "COMPLETED", "CANCELLED"];

export default function SellerDashboardPage() {
  const [data, setData] = useState<SellerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await sellerDashboardApi.get());
    } catch (requestError: unknown) {
      setError(errMsg(requestError, "Không tải được dashboard vận hành."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && data == null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="Tổng quan vận hành cửa hàng, không hiển thị dữ liệu tài chính." />
        <LoadingState label="Đang tải dashboard..." />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-24" />)}
        </div>
      </div>
    );
  }

  const statusData = STATUS_ORDER.map((status) => ({
    status,
    label: statusLabel(ORDER_STATUS_LABELS, status),
    orders: data?.ordersByStatus[status] ?? 0,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={data == null ? "Tổng quan vận hành cửa hàng." : `Shop: ${data.shop.name} · Dữ liệu vận hành theo thời gian thực`}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/seller/orders" variant="outline" size="sm">Quản lý đơn hàng</LinkButton>
            <LinkButton href="/seller/inventory" variant="outline" size="sm">Kiểm tra kho</LinkButton>
          </div>
        }
      />

      {error != null && <ErrorState message={error} onRetry={() => void load()} />}

      {data == null && error == null && !loading && (
        <EmptyState title="Chưa có dữ liệu vận hành" description="Dashboard sẽ hiển thị khi cửa hàng có sản phẩm hoặc đơn hàng." icon="▦" />
      )}

      {data != null && (
        <>
          <section className={`grid grid-cols-2 gap-3 lg:grid-cols-4 transition-opacity ${loading ? "opacity-55" : "opacity-100"}`} aria-label="Chỉ số vận hành">
            <StatCard label="Đơn chờ đóng gói" value={fmtNumber(data.kpis.preparingOrders)} sub="Trạng thái PREPARING" accent={data.kpis.preparingOrders > 0 ? "warning" : undefined} />
            <StatCard label="Đơn đang giao" value={fmtNumber(data.kpis.shippingOrders)} sub="Trạng thái SHIPPING" accent="info" />
            <StatCard label="Sản phẩm sắp hết hàng" value={fmtNumber(data.kpis.lowStockProducts)} sub="Tồn khả dụng ≤ 5" accent={data.kpis.lowStockProducts > 0 ? "danger" : undefined} />
            <StatCard label="Tổng đơn trong tháng" value={fmtNumber(data.kpis.monthlyOrders)} sub="Tính từ đầu tháng hiện tại" />
          </section>

          <div className={`grid gap-6 xl:grid-cols-2 transition-opacity ${loading ? "opacity-55" : "opacity-100"}`}>
            <Card as="section" className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Số lượng đơn theo ngày</h2>
              <p className="mt-1 text-xs text-zinc-500">7 ngày lịch gần nhất, bao gồm cả ngày không phát sinh đơn.</p>
              <div className="mt-4"><DailyOrderChart data={data.dailyOrders} /></div>
            </Card>

            <Card as="section" className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Phân bổ trạng thái đơn hàng</h2>
              <p className="mt-1 text-xs text-zinc-500">Toàn bộ đơn hiện có của shop theo từng trạng thái vận hành.</p>
              <div className="mt-4"><StatusBarChart data={statusData} /></div>
            </Card>
          </div>

          <Card as="section" className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng cần xử lý ngay</h2>
                <p className="mt-1 text-xs text-zinc-500">5 đơn PREPARING mới nhất đang chờ shop đóng gói.</p>
              </div>
              <LinkButton href="/seller/orders" variant="outline" size="sm">Mở danh sách chờ xử lý</LinkButton>
            </div>
            {data.preparingOrders.length === 0 ? (
              <div className="mt-4"><EmptyState title="Không có đơn chờ xử lý" description="Các đơn PREPARING mới sẽ xuất hiện tại đây." icon="✓" /></div>
            ) : (
              <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-900">
                {data.preparingOrders.map((order) => (
                  <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">{order.orderCode}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">{order.customerName} · {fmtNumber(order.itemCount)} dòng sản phẩm · {fmtDateTime(order.createdAt)}</p>
                    </div>
                    <LinkButton href="/seller/orders" variant="secondary" size="sm">Xử lý đơn</LinkButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
