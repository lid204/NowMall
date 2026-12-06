"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState } from "react";
import {
  sellerAnalyticsApi,
  type SellerAnalyticsPeriod,
  type SellerAnalyticsResponse,
} from "../../../lib/api";
import { errMsg, fmtDate, fmtNumber, fmtPrice } from "../../../lib/format";
import { ProductRevenueChart, RevenueLineChart } from "../../../components/seller-charts";
import { FinancePasswordGate } from "../../../components/finance-password-gate";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Skeleton,
  StatCard,
} from "../../../components/ui";

const PERIODS: { value: SellerAnalyticsPeriod; label: string }[] = [
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "all", label: "Tất cả" },
];

function RevenueReport() {
  const [period, setPeriod] = useState<SellerAnalyticsPeriod>("30d");
  const [data, setData] = useState<SellerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPeriod: SellerAnalyticsPeriod) => {
    setLoading(true);
    setError(null);
    try {
      setData(await sellerAnalyticsApi.get({ period: nextPeriod }));
    } catch (requestError: unknown) {
      setError(errMsg(requestError, "Không tải được báo cáo doanh thu."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(period);
  }, [load, period]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Báo cáo doanh thu"
        description={data == null ? "Số liệu tài chính thực từ các đơn đã thanh toán." : `Shop: ${data.shop.name} · Số liệu từ đơn thanh toán thành công`}
      />

      <Card as="section" className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kỳ báo cáo doanh thu">
          <span className="mr-1 text-sm font-medium text-zinc-700 dark:text-zinc-300">Kỳ báo cáo</span>
          {PERIODS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={period === option.value}
              onClick={() => setPeriod(option.value)}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                period === option.value
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              {option.label}
            </button>
          ))}
          {data != null && (
            <span className="ml-auto text-xs text-zinc-400">
              {data.period.from == null ? "Từ đầu đến nay" : `${fmtDate(data.period.from)} — `}{fmtDate(data.period.to)}
            </span>
          )}
        </div>
      </Card>

      {error != null && <ErrorState message={error} onRetry={() => void load(period)} />}

      {loading && data == null && !error && (
        <>
          <LoadingState label="Đang tải báo cáo doanh thu..." />
          <div className="grid gap-3 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-24" />)}
          </div>
        </>
      )}

      {!loading && data == null && error == null && (
        <EmptyState title="Chưa có dữ liệu doanh thu" description="Không có đơn thanh toán thành công trong kỳ đã chọn." icon="▤" />
      )}

      {data != null && (
        <div className={`space-y-6 transition-opacity ${loading ? "opacity-55" : "opacity-100"}`}>
          <section className="grid gap-3 sm:grid-cols-3" aria-label="Tổng hợp doanh thu">
            <StatCard label="Tổng doanh thu hàng bán (GMV)" value={fmtPrice(data.totals.gmv)} sub="Từ bản ghi đối soát của đơn đã thanh toán" />
            <StatCard label="Phí sàn khấu trừ" value={fmtPrice(data.totals.platformFee)} sub="Phí nền tảng theo settlement" accent="warning" />
            <StatCard label="Doanh thu thực nhận" value={fmtPrice(data.totals.netRevenue)} sub="Số tiền seller nhận sau phí" accent="success" />
          </section>

          <Card as="section" className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Doanh thu thực nhận theo ngày</h2>
            <p className="mt-1 text-xs text-zinc-500">Một đường duy nhất, zero-filled cho mọi ngày trong kỳ đã chọn.</p>
            <div className="mt-4"><RevenueLineChart data={data.dailyNetRevenue} /></div>
          </Card>

          <Card as="section" className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Top 5 sản phẩm theo doanh thu</h2>
            <p className="mt-1 text-xs text-zinc-500">Xếp theo tổng thành tiền dòng sản phẩm · {fmtNumber(data.topProducts.length)} sản phẩm.</p>
            {data.topProducts.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-400">Chưa có dữ liệu sản phẩm trong kỳ này.</p>
            ) : (
              <div className="mt-4"><ProductRevenueChart data={data.topProducts} /></div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

export default function SellerAnalyticsPage() {
  return (
    <FinancePasswordGate>
      <RevenueReport />
    </FinancePasswordGate>
  );
}
