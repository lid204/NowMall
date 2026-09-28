"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { sellerAnalyticsApi, type SellerAnalyticsResponse } from "../../../lib/api";
import { errMsg, fmtDate, fmtPrice, fmtNumber } from "../../../lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
  Skeleton,
  StatCard,
  Table,
  TD,
  TH,
  Badge,
  useToast,
} from "../../../components/ui";

type PeriodKey = "today" | "7d" | "30d" | "90d" | "custom";

const PERIOD_SELECT_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: "today", label: "Hôm nay" },
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
  { value: "90d", label: "90 ngày qua" },
  { value: "custom", label: "Tùy chọn" },
];

const STATUS_ORDER = ["PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "CANCELLED"] as const;
const STATUS_LABEL: Record<string, string> = {
  PREPARING: "Chờ xử lý",
  PACKED: "Đã đóng gói",
  SHIPPING: "Đang giao",
  ARRIVED: "Đã đến nơi",
  DELIVERED: "Đã giao",
  CANCELLED: "Đã hủy",
};
const STATUS_TONE: Record<string, "warning" | "info" | "success" | "error" | "neutral"> = {
  PREPARING: "warning",
  PACKED: "info",
  SHIPPING: "info",
  ARRIVED: "info",
  DELIVERED: "success",
  CANCELLED: "error",
};

function RevenueBars({ series }: { series: { date: string; revenue: string }[] }) {
  const max = Math.max(...series.map((r) => Number(r.revenue)), 1);
  return (
    <div className="space-y-2">
      {series.map((row) => {
        const pct = (Number(row.revenue) / max) * 100;
        return (
          <div key={row.date} className="flex items-center gap-3">
            <span className="w-20 shrink-0 text-right text-xs text-zinc-500">{fmtDate(row.date)}</span>
            <div className="h-7 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
              <div
                className="flex h-full items-center justify-end rounded-full bg-zinc-900 pr-2 dark:bg-zinc-100"
                style={{ width: `${Math.max(pct, 6)}%` }}
              >
                <span className="text-[11px] font-medium text-white dark:text-zinc-900">{fmtPrice(row.revenue)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function SellerDashboardPage() {
  const { push } = useToast();
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<SellerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(
    async (p: PeriodKey, f?: string, t?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params: Record<string, string> = { period: p };
        if (p === "custom") {
          if (!f || !t) {
            setError("Vui lòng chọn từ ngày và đến ngày.");
            setLoading(false);
            return;
          }
          params.from = f;
          params.to = t;
        }
        const res = await sellerAnalyticsApi.get(params);
        setData(res);
      } catch (err: unknown) {
        setError(errMsg(err, "Không tải được dữ liệu dashboard."));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (period !== "custom") void fetchData(period);
    else if (from && to) void fetchData("custom", from, to);
    else setLoading(false);
  }, [period, from, to, fetchData]);

  const handleApplyCustom = () => {
    if (!from || !to) {
      push("error", "Vui lòng chọn từ ngày và đến ngày.");
      return;
    }
    void fetchData("custom", from, to);
  };

  if (loading && data == null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="Tổng quan hoạt động cửa hàng của bạn." />
        <LoadingState label="Đang tải dashboard..." />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          data != null
            ? `Shop: ${data.shop.name} · ${data.shop.slug} · ${data.period.preset}`
            : "Tổng quan hoạt động cửa hàng của bạn."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton href="/seller/orders" variant="outline" size="sm">
              Đơn hàng
            </LinkButton>
            <LinkButton href="/seller/products" variant="outline" size="sm">
              Sản phẩm
            </LinkButton>
            <LinkButton href="/seller/analytics" variant="secondary" size="sm">
              Phân tích chi tiết
            </LinkButton>
          </div>
        }
      />

      {/* Period filter */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="period-select" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Kỳ báo cáo
          </label>
          <select
            id="period-select"
            value={period}
            onChange={(e) => setPeriod(e.target.value as PeriodKey)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            {PERIOD_SELECT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label="Từ ngày"
                className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
              <span className="text-xs text-zinc-400">đến</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="Đến ngày"
                className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
              <button
                type="button"
                onClick={handleApplyCustom}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
              >
                Áp dụng
              </button>
            </div>
          )}
        </div>
      </Card>

      {error != null && <ErrorState message={error} onRetry={() => void fetchData(period, from, to)} />}

      {data == null && error == null && !loading && (
        <EmptyState
          title="Chưa có dữ liệu"
          description="Không có dữ liệu thống kê cho kỳ đã chọn. Thử đổi kỳ báo cáo hoặc kiểm tra lại sau."
          icon="📊"
        />
      )}

      {data != null && (
        <>
          {/* KPI cards */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Tổng doanh thu" value={fmtPrice(data.revenue.total)} sub={`${data.period.preset} · chưa tính đơn hủy`} accent="success" />
            <StatCard label="Tổng đơn hàng" value={fmtNumber(data.orders.total)} sub="Tất cả trạng thái" />
            <StatCard label="Tổng sản phẩm" value={fmtNumber(data.products.total)} sub="Đang bán + nháp + tạm tắt" />
            <StatCard
              label="Tổng tồn kho"
              value={fmtNumber(data.products.inventory.totalQuantity)}
              sub={data.products.inventory.lowStock > 0 ? `${data.products.inventory.lowStock} sắp hết (≤5)` : "Không có cảnh báo"}
              accent={data.products.inventory.lowStock > 0 ? "warning" : undefined}
            />
          </section>

          {/* Order status */}
          <section>
            <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng theo trạng thái</h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {STATUS_ORDER.map((k) => (
                <Card key={k} className="p-3 text-center">
                  <Badge tone={STATUS_TONE[k] ?? "neutral"}>{STATUS_LABEL[k]}</Badge>
                  <p className="mt-2 text-lg font-bold text-zinc-900 dark:text-zinc-50">{data.orders.byStatus[k] ?? 0}</p>
                  <p className="text-[11px] text-zinc-400">{k}</p>
                </Card>
              ))}
            </div>
          </section>

          {/* Revenue series */}
          {data.revenue.series != null && data.revenue.series.length > 0 && (
            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Doanh thu theo ngày</h2>
              <p className="mt-1 text-xs text-zinc-500">Biểu đồ cột ngang theo doanh thu thực tế từng ngày.</p>
              <div className="mt-4">
                <RevenueBars series={data.revenue.series} />
              </div>
              <div className="mt-4 overflow-x-auto">
                <Table>
                  <thead>
                    <tr>
                      <TH>Ngày</TH>
                      <TH>Doanh thu</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {data.revenue.series.map((row) => (
                      <tr key={row.date}>
                        <TD>{fmtDate(row.date)}</TD>
                        <TD className="font-medium">{fmtPrice(row.revenue)}</TD>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </Card>
          )}

          {/* Inventory */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tồn kho</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Sắp hết (≤5): <span className="font-semibold text-amber-600">{data.products.inventory.lowStock}</span> sản phẩm
            </p>
            {data.products.inventory.lowStockItems.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {data.products.inventory.lowStockItems.map((item) => (
                  <li
                    key={item.productId}
                    className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950"
                  >
                    <span className="font-medium">{item.name}</span>
                    <Badge tone="warning">Còn {item.quantity}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-zinc-400">Không có sản phẩm sắp hết.</p>
            )}
            <div className="mt-3">
              <Link href="/seller/inventory" className="text-sm font-medium text-zinc-900 underline dark:text-zinc-100">
                Quản lý kho →
              </Link>
            </div>
          </Card>

          {/* Top products */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Top sản phẩm bán chạy</h2>
            {data.topProducts.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Chưa có dữ liệu bán hàng trong kỳ này.</p>
            ) : (
              <div className="mt-3">
                <div className="mb-3 space-y-2">
                  {(() => {
                    const maxQty = Math.max(...data.topProducts.map((p) => p.quantitySold), 1);
                    return data.topProducts.map((p, i) => (
                      <div key={p.productId} className="flex items-center gap-3">
                        <span className="w-6 shrink-0 text-center text-xs font-bold text-zinc-500">#{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-sm">{p.productName}</span>
                        <div className="h-6 w-24 shrink-0 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
                          <div className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100" style={{ width: `${(p.quantitySold / maxQty) * 100}%` }} />
                        </div>
                        <span className="w-12 shrink-0 text-right text-xs font-medium">{p.quantitySold} đã bán</span>
                      </div>
                    ));
                  })()}
                </div>
                <Table>
                  <thead>
                    <tr>
                      <TH>#</TH>
                      <TH>Sản phẩm</TH>
                      <TH>Đã bán</TH>
                      <TH>Doanh thu</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topProducts.map((p, i) => (
                      <tr key={p.productId}>
                        <TD>{i + 1}</TD>
                        <TD className="font-medium">{p.productName}</TD>
                        <TD>{fmtNumber(p.quantitySold)}</TD>
                        <TD className="font-medium">{fmtPrice(p.revenue)}</TD>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
