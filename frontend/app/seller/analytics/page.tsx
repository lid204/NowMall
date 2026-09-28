"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { sellerAnalyticsApi, type SellerAnalyticsResponse } from "../../../lib/api";
import { errMsg, fmtDate, fmtPrice, fmtNumber } from "../../../lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Skeleton,
  StatCard,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";

type Period = "7d" | "30d" | "90d" | "custom";

const OPTIONS: { value: Period; label: string }[] = [
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
  { value: "90d", label: "90 ngày qua" },
  { value: "custom", label: "Tùy chọn" },
];

export default function SellerAnalyticsPage() {
  const { push } = useToast();
  const [period, setPeriod] = useState<Period>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<SellerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async (p: Period, f?: string, t?: string) => {
    setLoading(true);
    setError(null);
    const useCustom = p === "custom";
    if (useCustom && (!f || !t)) {
      setError("Vui lòng chọn từ ngày và đến ngày.");
      setLoading(false);
      return;
    }
    try {
      const params: Record<string, string> = { period: p };
      if (useCustom) {
        params.from = f!;
        params.to = t!;
      }
      const res = await sellerAnalyticsApi.get(params);
      setData(res);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được dữ liệu phân tích."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (period !== "custom") void fetchData(period);
    else if (from && to) void fetchData("custom", from, to);
    else setLoading(false);
  }, [period, from, to, fetchData]);

  const handleApply = () => {
    if (!from || !to) {
      push("error", "Vui lòng chọn từ ngày và đến ngày.");
      return;
    }
    void fetchData("custom", from, to);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phân tích"
        description={data != null ? `Shop: ${data.shop.name} · ${data.shop.slug} · ${data?.period.preset ?? period}` : "Doanh thu, đơn hàng và sản phẩm — số liệu thực từ API."}
        actions={<Link href="/seller/dashboard" className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">Về Dashboard</Link>}
      />

      {/* Controls */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="ana-period" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Kỳ
          </label>
          <select
            id="ana-period"
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            {OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Từ ngày" className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
              <span className="text-xs text-zinc-400">đến</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Đến ngày" className="rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
              <button type="button" onClick={handleApply} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
                Áp dụng
              </button>
            </div>
          )}
          <span className="ml-auto text-xs text-zinc-400">
            {data != null ? `${fmtDate(data.period.from)} — ${fmtDate(data.period.to)}` : ""}
          </span>
        </div>
      </Card>

      {error != null && <ErrorState message={error} onRetry={() => void fetchData(period, from, to)} />}

      {loading && data == null && !error && (
        <>
          <LoadingState label="Đang tải dữ liệu phân tích..." />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        </>
      )}

      {!loading && data == null && error == null && <EmptyState title="Chưa có dữ liệu phân tích" description="Không có dữ liệu thống kê cho kỳ đã chọn." icon="📈" />}

      {data != null && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Tổng doanh thu" value={fmtPrice(data.revenue.total)} sub={`${data.period.preset}`} accent="success" />
            <StatCard label="Tổng đơn hàng" value={fmtNumber(data.orders.total)} sub="Mọi trạng thái" />
            <StatCard label="Tổng sản phẩm" value={fmtNumber(data.products.total)} />
            <StatCard
              label="Cảnh báo tồn kho"
              value={fmtNumber(data.products.inventory.lowStock)}
              sub="Sản phẩm ≤ 5"
              accent={data.products.inventory.lowStock > 0 ? "warning" : undefined}
            />
          </div>

          {/* Revenue chart (bars from real series) */}
          {data.revenue.series != null && data.revenue.series.length > 0 ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Doanh thu theo ngày</h2>
              <p className="mt-1 text-xs text-zinc-500">Số liệu thực từ API — mỗi cột là một ngày trong kỳ.</p>
              <div className="mt-4 space-y-2">
                {(() => {
                  const max = Math.max(...data.revenue.series!.map((r) => Number(r.revenue)), 1);
                  return data.revenue.series!.map((row) => {
                    const pct = (Number(row.revenue) / max) * 100;
                    return (
                      <div key={row.date} className="flex items-center gap-3">
                        <span className="w-20 shrink-0 text-right text-xs text-zinc-500">{fmtDate(row.date)}</span>
                        <div className="h-7 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
                          <div
                            className="flex h-full items-center justify-end rounded-full bg-zinc-900 pr-2.5 dark:bg-zinc-100"
                            style={{ width: `${Math.max(pct, 8)}%` }}
                          >
                            <span className="whitespace-nowrap text-[11px] font-medium text-white dark:text-zinc-900">{fmtPrice(row.revenue)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
              <div className="mt-5 overflow-x-auto">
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
          ) : (
            <Card className="p-8 text-center text-sm text-zinc-500">Không có dữ liệu doanh thu theo ngày trong kỳ này.</Card>
          )}

          {/* Orders by status */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Đơn hàng theo trạng thái</h2>
            <div className="mt-4">
              {(() => {
                const max = Math.max(...Object.values(data.orders.byStatus), 1);
                const order: [string, string][] = [
                  ["PREPARING", "Chờ xử lý"],
                  ["PACKED", "Đã đóng gói"],
                  ["SHIPPING", "Đang giao"],
                  ["ARRIVED", "Đã đến nơi"],
                  ["DELIVERED", "Đã giao"],
                  ["CANCELLED", "Đã hủy"],
                ];
                return order.map(([k, label]) => {
                  const v = data.orders.byStatus[k] ?? 0;
                  const pct = (v / max) * 100;
                  return (
                    <div key={k} className="flex items-center gap-3 py-1.5">
                      <span className="w-28 shrink-0 text-right text-xs text-zinc-600 dark:text-zinc-400">{label}</span>
                      <div className="h-6 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
                        <div className="flex h-full items-center justify-end rounded-full bg-zinc-700 pr-2 dark:bg-zinc-300" style={{ width: `${Math.max(pct, v > 0 ? 12 : 4)}%` }}>
                          <span className="text-[11px] font-medium text-white dark:text-zinc-900">{fmtNumber(v)}</span>
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
            <div className="mt-4 overflow-x-auto">
              <Table>
                <thead>
                  <tr>
                    <TH>Trạng thái</TH>
                    <TH>Số đơn</TH>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(data.orders.byStatus).map(([k, v]) => (
                    <tr key={k}>
                      <TD>{k}</TD>
                      <TD>{fmtNumber(v as number)}</TD>
                    </tr>
                  ))}
                  {Object.keys(data.orders.byStatus).length === 0 && (
                    <tr>
                      <td colSpan={2} className="border-b border-zinc-100 px-4 py-3 text-center text-zinc-400 dark:border-zinc-900">
                        Chưa có đơn hàng.
                      </td>
                    </tr>
                  )}
                </tbody>
              </Table>
            </div>
          </Card>

          {/* Low stock */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Cảnh báo tồn kho</h2>
            {data.products.inventory.lowStockItems.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">Không có sản phẩm sắp hết.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.products.inventory.lowStockItems.map((item) => (
                  <li key={item.productId} className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950">
                    <span className="font-medium">{item.name}</span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:bg-zinc-900 dark:text-amber-300">
                      Còn {item.quantity}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Top products */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Top sản phẩm bán chạy</h2>
            {data.topProducts.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">Chưa có dữ liệu bán hàng trong kỳ này.</p>
            ) : (
              <>
                <div className="mt-3 space-y-2">
                  {(() => {
                    const maxQty = Math.max(...data.topProducts.map((p) => p.quantitySold), 1);
                    return data.topProducts.map((p, i) => (
                      <div key={p.productId} className="flex items-center gap-3 py-1">
                        <span className="w-6 shrink-0 text-center text-xs font-bold text-zinc-500">#{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-zinc-900 dark:text-zinc-100">{p.productName}</span>
                        <div className="h-6 w-24 shrink-0 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
                          <div className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100" style={{ width: `${(p.quantitySold / maxQty) * 100}%` }} />
                        </div>
                        <span className="w-14 shrink-0 text-right text-xs font-medium">{p.quantitySold} đã bán</span>
                      </div>
                    ));
                  })()}
                </div>
                <div className="mt-4 overflow-x-auto">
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
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
