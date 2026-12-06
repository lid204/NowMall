"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AdminCommerceTrendChart } from "../../../components/admin-charts";
import {
  Alert,
  Card,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
} from "../../../components/ui";
import {
  adminDashboardApi,
  type AdminDashboardOverview,
} from "../../../lib/api";
import { errMsg, fmtNumber, fmtPrice } from "../../../lib/format";

const PERIODS = [
  { value: "7d" as const, label: "7 ngày" },
  { value: "30d" as const, label: "30 ngày" },
];

function LoadingFrame() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-24" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-96" />
    </>
  );
}

export default function AdminDashboardPage() {
  const [period, setPeriod] = useState<"7d" | "30d">("7d");
  const [data, setData] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPeriod: "7d" | "30d") => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminDashboardApi.overview({ period: nextPeriod }));
    } catch (cause: unknown) {
      setError(errMsg(cause, "Không thể tải trung tâm điều hành"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminDashboardApi
      .overview({ period })
      .then((response) => {
        if (!cancelled) setData(response);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errMsg(cause, "Không thể tải trung tâm điều hành"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Trung tâm điều hành"
        description="GMV, doanh thu nền tảng và các hàng đợi cần xử lý trên toàn sàn."
        actions={
          <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900" aria-label="Kỳ biểu đồ">
            {PERIODS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={period === item.value}
                onClick={() => setPeriod(item.value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${period === item.value ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50" : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        }
      />

      {error != null && data != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading && data == null && <LoadingFrame />}
      {error != null && data == null && (
        <ErrorState message={error} onRetry={() => void load(period)} />
      )}

      {data != null && (
        <div className={loading ? "space-y-6 opacity-60" : "space-y-6"} aria-busy={loading}>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Chỉ số điều hành">
            <StatCard label="GMV toàn nền tảng" value={fmtPrice(data.kpis.gmv)} sub="Thanh toán thành công" accent="info" />
            <StatCard label="Hoa hồng nền tảng" value={fmtPrice(data.kpis.platformRevenue)} sub="Theo settlement hợp lệ" accent="success" />
            <StatCard label="Đơn hàng hợp lệ" value={fmtNumber(data.kpis.validOrders)} sub="Đã thanh toán, chưa hủy" />
            <StatCard label="Shop đang hoạt động" value={fmtNumber(data.kpis.activeShops)} sub="Trạng thái ACTIVE" />
          </section>

          <section aria-labelledby="triage-heading">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 id="triage-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Hàng đợi ưu tiên</h2>
                <p className="mt-0.5 text-xs text-zinc-500">Đi thẳng đến màn hình xử lý chuyên dụng.</p>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <Link href="/admin/withdrawals" className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100">
                <Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-sm">
                  <p className="text-xs font-medium text-zinc-500">Yêu cầu rút tiền chờ duyệt</p>
                  <p className="mt-2 text-2xl font-semibold text-amber-600">{fmtNumber(data.triage.pendingWithdrawals)}</p>
                  <p className="mt-2 text-xs text-zinc-500">Mở quản lý rút tiền →</p>
                </Card>
              </Link>
              <Link href="/admin/returns" className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100">
                <Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-sm">
                  <p className="text-xs font-medium text-zinc-500">Khiếu nại trả hàng / hoàn tiền</p>
                  <p className="mt-2 text-2xl font-semibold text-rose-600">{fmtNumber(data.triage.openReturns)}</p>
                  <p className="mt-2 text-xs text-zinc-500">Mở quản lý trả hàng →</p>
                </Card>
              </Link>
              <Link href="/admin/livestreams" className="rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100">
                <Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-sm">
                  <p className="text-xs font-medium text-zinc-500">Báo cáo vi phạm livestream</p>
                  <p className="mt-2 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{fmtNumber(data.triage.livestreamReports)}</p>
                  <p className="mt-2 text-xs text-zinc-500">Phase 3 sẽ bổ sung nguồn báo cáo →</p>
                </Card>
              </Link>
            </div>
          </section>

          <Card className="p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Xu hướng thương mại</h2>
              <p className="mt-1 text-xs text-zinc-500">GMV và số đơn dùng hai biểu đồ nhỏ cùng ngày, không dùng trục kép.</p>
            </div>
            <AdminCommerceTrendChart data={data.trend} />
          </Card>
        </div>
      )}
    </div>
  );
}
