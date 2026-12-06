"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from "react";
import { AdminCashflowChart } from "../../../components/admin-charts";
import {
  Alert,
  BoundedTableBody,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
  Table,
  TD,
  TH,
} from "../../../components/ui";
import {
  adminReportsApi,
  type AdminReportsPeriod,
  type AdminReportsResponse,
} from "../../../lib/api";
import { errMsg, fmtNumber, fmtPrice } from "../../../lib/format";

const PERIODS: { value: AdminReportsPeriod; label: string }[] = [
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "all", label: "Tất cả" },
];

function LoadingFrame() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-24" />)}
      </div>
      <Skeleton className="h-[34rem]" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </>
  );
}

export default function AdminReportsPage() {
  const [period, setPeriod] = useState<AdminReportsPeriod>("30d");
  const [data, setData] = useState<AdminReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (nextPeriod: AdminReportsPeriod) => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminReportsApi.get({ period: nextPeriod }));
    } catch (cause: unknown) {
      setError(errMsg(cause, "Không thể tải báo cáo quản trị"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminReportsApi
      .get({ period })
      .then((response) => {
        if (!cancelled) setData(response);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errMsg(cause, "Không thể tải báo cáo quản trị"));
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
        title="Báo cáo quản trị"
        description="Dòng tiền thực, sản phẩm dẫn đầu và hàng tồn chậm luân chuyển trên toàn sàn."
        actions={
          <div className="flex rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900" aria-label="Kỳ báo cáo">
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

      {error != null && data != null && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}
      {loading && data == null && <LoadingFrame />}
      {error != null && data == null && <ErrorState message={error} onRetry={() => void load(period)} />}

      {data != null && (
        <div className={loading ? "space-y-6 opacity-60" : "space-y-6"} aria-busy={loading}>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Tổng hợp dòng tiền">
            <StatCard label="GMV" value={fmtPrice(data.cashflow.gmv)} sub="Thanh toán thành công trong kỳ" accent="info" />
            <StatCard label="Phí nền tảng" value={fmtPrice(data.cashflow.platformFee)} sub="Settlement hợp lệ trong kỳ" accent="success" />
            <StatCard label="Escrow seller" value={fmtPrice(data.cashflow.escrowBalance)} sub="Snapshot holdBalance hiện tại" accent="warning" />
            <StatCard label="Seller khả dụng" value={fmtPrice(data.cashflow.availableSellerBalance)} sub="Snapshot balance hiện tại" />
            <StatCard label="Đã rút hoàn tất" value={fmtPrice(data.cashflow.completedWithdrawals)} sub="Theo thời điểm cập nhật trong kỳ" />
          </section>

          <Card className="p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Xu hướng dòng tiền</h2>
              <p className="mt-1 text-xs text-zinc-500">Ba thước đo dùng small multiples riêng, cùng trục ngày và có bảng dữ liệu đầy đủ.</p>
            </div>
            {data.dailyCashflow.length === 0 ? (
              <EmptyState title="Chưa có dòng tiền trong kỳ" description="Chọn kỳ khác hoặc chờ giao dịch mới." icon="📈" />
            ) : (
              <AdminCashflowChart data={data.dailyCashflow} />
            )}
          </Card>

          <section className="space-y-3" aria-labelledby="top-products-heading">
            <div>
              <h2 id="top-products-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Top 10 sản phẩm theo doanh thu</h2>
              <p className="mt-1 text-xs text-zinc-500">Chỉ gồm order item thuộc đơn đã thanh toán và không bị hủy.</p>
            </div>
            {data.topProducts.length === 0 ? (
              <EmptyState title="Chưa có sản phẩm bán trong kỳ" icon="🏆" />
            ) : (
              <Table>
                <thead><tr><TH>#</TH><TH>Sản phẩm</TH><TH>Shop</TH><TH className="text-right">Đã bán</TH><TH className="text-right">Doanh thu</TH></tr></thead>
                <BoundedTableBody colSpan={5}>
                  {data.topProducts.map((product, index) => (
                    <tr key={product.productId}>
                      <TD className="font-semibold">{index + 1}</TD>
                      <TD className="font-medium text-zinc-900 dark:text-zinc-100">{product.productName}</TD>
                      <TD>{product.shop.name}</TD>
                      <TD className="text-right tabular-nums">{fmtNumber(product.quantitySold)}</TD>
                      <TD className="text-right font-semibold tabular-nums">{fmtPrice(product.revenue)}</TD>
                    </tr>
                  ))}
                </BoundedTableBody>
              </Table>
            )}
          </section>

          <section className="space-y-3" aria-labelledby="slow-inventory-heading">
            <div>
              <h2 id="slow-inventory-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Hàng tồn chậm luân chuyển</h2>
              <p className="mt-1 text-xs text-zinc-500">Còn tồn khả dụng nhưng không phát sinh doanh số hợp lệ trong kỳ đã chọn.</p>
            </div>
            {data.slowMovingProducts.length === 0 ? (
              <EmptyState title="Không có hàng tồn chậm luân chuyển" description="Mọi sản phẩm có tồn khả dụng đều đã có doanh số trong kỳ." icon="✓" />
            ) : (
              <Table>
                <thead><tr><TH>Sản phẩm</TH><TH>Shop</TH><TH className="text-right">Tồn tổng</TH><TH className="text-right">Đang giữ</TH><TH className="text-right">Khả dụng</TH></tr></thead>
                <BoundedTableBody colSpan={5}>
                  {data.slowMovingProducts.map((product) => (
                    <tr key={product.productId}>
                      <TD className="font-medium text-zinc-900 dark:text-zinc-100">{product.productName}</TD>
                      <TD>{product.shop.name}</TD>
                      <TD className="text-right tabular-nums">{fmtNumber(product.quantity)}</TD>
                      <TD className="text-right tabular-nums">{fmtNumber(product.reservedQuantity)}</TD>
                      <TD className="text-right font-semibold tabular-nums">{fmtNumber(product.availableQuantity)}</TD>
                    </tr>
                  ))}
                </BoundedTableBody>
              </Table>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
