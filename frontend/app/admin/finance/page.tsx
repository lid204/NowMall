"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  adminFinanceApi,
  type AdminFinanceOverview,
  type FinancialTransaction,
  type Paged,
  type PlatformFeeRow,
  type SellerSettlement,
} from "../../../lib/api";
import { errMsg, fmtDate, fmtPrice } from "../../../lib/format";
import {
  Alert,
  Badge,
  BoundedTableBody,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  Skeleton,
  StatCard,
  Tabs,
  Table,
  TD,
  TH,
} from "../../../components/ui";

type FinanceTab = "overview" | "transactions" | "settlements";
const FINANCE_TABS: { key: FinanceTab; label: string }[] = [
  { key: "overview", label: "Tổng quan" },
  { key: "transactions", label: "Giao dịch" },
  { key: "settlements", label: "Đối soát Seller" },
];

const PERIODS = [
  { key: "today", label: "Hôm nay" },
  { key: "7d", label: "7 ngày" },
  { key: "30d", label: "30 ngày" },
  { key: "custom", label: "Tùy chọn" },
] as const;
type PeriodKey = (typeof PERIODS)[number]["key"];

function KpiCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: "success" | "warning" | "danger" | "info";
}) {
  return <StatCard label={label} value={value} sub={sub} accent={accent} />;
}

function OverviewTab({
  overview,
  loading,
  error,
  period,
  setPeriod,
  from,
  setFrom,
  to,
  setTo,
  onApplyCustom,
  onRetry,
}: {
  overview: AdminFinanceOverview | null;
  loading: boolean;
  error: string | null;
  period: PeriodKey;
  setPeriod: (k: PeriodKey) => void;
  from: string;
  setFrom: (v: string) => void;
  to: string;
  setTo: (v: string) => void;
  onApplyCustom: () => void;
  onRetry: () => void;
}) {
  if (loading && overview == null) {
    return (
      <div className="space-y-4">
        <LoadingState label="Đang tải tổng quan tài chính..." />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    );
  }
  if (error != null && overview == null) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }
  if (overview == null) return null;

  const hasRevenue = overview.series.length > 0;
  const hasTxnTypes = Object.keys(overview.transactionsByType).length > 0;

  return (
    <div className="space-y-6">
      {/* Period selector */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                period === p.key
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "border border-zinc-300 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400"
              }`}
            >
              {p.label}
            </button>
          ))}
          {period === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="fin-from">
                Từ ngày
              </label>
              <input
                id="fin-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
              <span className="text-xs text-zinc-400">đến</span>
              <label className="sr-only" htmlFor="fin-to">
                Đến ngày
              </label>
              <input
                id="fin-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
              <Button size="sm" onClick={onApplyCustom}>
                Áp dụng
              </Button>
            </div>
          )}
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          Kỳ: {overview.period.preset} · {fmtDate(overview.period.from)} → {fmtDate(overview.period.to)}
        </p>
      </Card>

      {error != null && <Alert tone="error" onClose={onRetry}>{error}</Alert>}

      {/* Finance KPI — exact field names, separately */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard label="Tổng tiền hàng (gross)" value={fmtPrice(overview.finance.grossProductAmount)} sub={overview.period.preset} accent="info" />
        <KpiCard label="Khách đã trả" value={fmtPrice(overview.finance.customerPaid)} sub="CustomerPaid total" accent="info" />
        <KpiCard label="Phí platform" value={fmtPrice(overview.finance.platformFee)} sub="Không phải lợi nhuận toàn bộ" />
        <KpiCard label="Tiền đối soát seller" value={fmtPrice(overview.finance.sellerSettlement)} sub="Seller settlement" accent="success" />
        <KpiCard label="Giảm giá seller chịu" value={fmtPrice(overview.transactionsByType.DISCOUNT_SELLER?.sum ?? "0")} sub="DISCOUNT_SELLER" />
        <KpiCard label="Giảm giá sàn chịu" value={fmtPrice(overview.finance.adminExpense)} sub="DISCOUNT_ADMIN" />
        <KpiCard label="Phí vận chuyển" value={fmtPrice(overview.transactionsByType.SHIPPING_FEE?.sum ?? "0")} sub="SHIPPING_FEE" />
        <KpiCard label="Giảm giá vận chuyển" value={fmtPrice(overview.transactionsByType.SHIPPING_SUBSIDY?.sum ?? "0")} sub="SHIPPING_SUBSIDY" />
        <KpiCard label="Tài trợ ship (NowMall)" value={fmtPrice(overview.finance.shippingSubsidy)} sub="SHIPPING_SUBSIDY" accent="info" />
        <KpiCard label="Tổng giao dịch" value={String(overview.financeCounts.financeTxns)} sub="FinancialTransaction" />
        <KpiCard label="Phí sàn" value={String(overview.financeCounts.fees)} sub="PlatformFee rows" />
        <KpiCard label="Đối soát" value={`${overview.settlementsByStatus.PENDING ?? 0} PENDING · ${overview.settlementsByStatus.READY ?? 0} READY · ${overview.settlementsByStatus.SETTLED ?? 0} SETTLED`} />
      </section>

      {/* Revenue series */}
      {hasRevenue ? (
        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Doanh thu theo ngày</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-80 border-collapse bg-white text-sm dark:bg-zinc-950">
              <thead>
                <tr>
                  <TH>Ngày</TH>
                  <TH className="text-right">Doanh thu</TH>
                </tr>
              </thead>
              <BoundedTableBody colSpan={2}>
                {overview.series.map((row) => (
                  <tr key={row.date}>
                    <TD className="text-xs text-zinc-600 dark:text-zinc-400">{fmtDate(row.date)}</TD>
                    <TD className="text-right font-medium text-zinc-900 dark:text-zinc-100">{fmtPrice(row.revenue)}</TD>
                  </tr>
                ))}
              </BoundedTableBody>
            </table>
          </div>
        </Card>
      ) : (
        <EmptyState title="Chưa có dữ liệu doanh thu theo ngày" description="Biểu đồ doanh thu sẽ xuất hiện khi có đơn hàng trong kỳ đã chọn." icon="📈" />
      )}

      {/* Breakdown by transaction type */}
      <section>
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tài chính theo loại giao dịch</h2>
        {!hasTxnTypes ? (
          <div className="mt-2">
            <EmptyState title="Chưa có giao dịch tài chính" description="Giao dịch tài chính phát sinh khi đơn hàng thanh toán thành công." icon="💳" />
          </div>
        ) : (
          <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-80 border-collapse bg-white text-sm dark:bg-zinc-950">
              <thead>
                <tr>
                  <TH>Loại giao dịch</TH>
                  <TH className="text-right">Tổng tiền</TH>
                  <TH className="text-right">Số lượng</TH>
                </tr>
              </thead>
              <BoundedTableBody colSpan={3}>
                {Object.entries(overview.transactionsByType).map(([type, stat]) => (
                  <tr key={type}>
                    <TD className="font-mono text-xs font-medium">{type}</TD>
                    <TD className="text-right font-medium">{fmtPrice(stat.sum)}</TD>
                    <TD className="text-right text-zinc-500">{stat.count}</TD>
                  </tr>
                ))}
              </BoundedTableBody>
            </table>
          </div>
        )}
      </section>

      <Card className="border-dashed p-4">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Chú giải tài chính</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          <li>Tổng tiền hàng (gross) = tổng productAmount trước mọi giảm giá.</li>
          <li>Giảm giá do người bán chịu và giảm giá do sàn chịu là hai khoản riêng biệt — không gộp chung.</li>
          <li>Phí vận chuyển và giảm giá vận chuyển tách riêng; tài trợ ship của NowMall (SHIPPING_SUBSIDY) không trừ vào seller.</li>
          <li>Phí platform = phí sàn tính trên sellerGross — không phải lợi nhuận toàn bộ của sàn.</li>
          <li>Tiền đối soát seller = số tiền seller được nhận sau khi trừ phí và giảm giá seller chịu.</li>
          <li>1 Payment → N Order (multi-shop) — tài chính hạch toán trên từng Order.</li>
        </ul>
      </Card>
    </div>
  );
}

function PlatformFeesSection() {
  const [data, setData] = useState<Paged<PlatformFeeRow> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminFinanceApi
      .fees({ page, limit: 20 })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải phí platform"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page]);

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
        Phí platform (Platform Fee — tính trên sellerGross)
      </h2>
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : error != null ? (
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      ) : data == null || data.data.length === 0 ? (
        <EmptyState title="Chưa có phí platform" description="Phí platform được ghi khi đơn hàng được phân bổ tài chính." icon="🏷️" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <TH>Order</TH>
                <TH className="text-right">Báo giá sàn (base)</TH>
                <TH className="text-right">Tỷ lệ</TH>
                <TH className="text-right">Phí platform</TH>
                <TH>Ngày</TH>
              </tr>
            </thead>
            <BoundedTableBody colSpan={5}>
              {data.data.map((f) => (
                <tr key={f.id}>
                  <TD className="font-mono text-xs">{f.orderId.slice(0, 10)}…</TD>
                  <TD className="text-right">{fmtPrice(f.calculationBase)}</TD>
                  <TD className="text-right">{(Number(f.feeRate) * 100).toFixed(2)}%</TD>
                  <TD className="text-right font-medium">{fmtPrice(f.feeAmount)}</TD>
                  <TD className="text-xs text-zinc-500">{fmtDate(f.createdAt)}</TD>
                </tr>
              ))}
            </BoundedTableBody>
          </Table>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={setPage} unitLabel="bản ghi phí" />
        </>
      )}
    </section>
  );
}

function TransactionsTab() {
  const [data, setData] = useState<Paged<FinancialTransaction> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState("");

  useEffect(() => {
    setPage(1);
  }, [typeFilter]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminFinanceApi
      .transactions({ page, limit: 20, type: typeFilter || undefined })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải giao dịch"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, typeFilter]);

  if (loading && data == null) {
    return (
      <div className="space-y-3">
        <LoadingState label="Đang tải giao dịch tài chính..." />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  }
  if (error != null && data == null) return <ErrorState message={error} onRetry={() => window.location.reload()} />;

  const types = [
    "",
    "PAYMENT_RECEIVED",
    "PLATFORM_FEE",
    "SELLER_SETTLEMENT",
    "DISCOUNT_SELLER",
    "DISCOUNT_ADMIN",
    "SHIPPING_FEE",
    "SHIPPING_SUBSIDY",
    "REFUND",
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-56">
            <label htmlFor="txn-type" className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Loại giao dịch
            </label>
            <select
              id="txn-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="">Tất cả</option>
              {types
                .filter(Boolean)
                .map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
            </select>
          </div>
        </div>
      </Card>

      {error != null && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      {data == null || data.data.length === 0 ? (
        <EmptyState title="Chưa có giao dịch tài chính" description="Giao dịch sẽ xuất hiện khi có thanh toán thành công." icon="💳" />
      ) : (
        <>
          {/* Mobile */}
          <div className="space-y-3 md:hidden">
            {data.data.map((t) => (
              <Card key={t.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="neutral">{t.type}</Badge>
                  <Badge tone={t.status === "COMPLETED" ? "success" : t.status === "PENDING" ? "warning" : "neutral"}>
                    {t.status}
                  </Badge>
                </div>
                <p className="mt-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{fmtPrice(t.amount)}</p>
                <p className="mt-1 font-mono text-xs text-zinc-500">Order {t.orderId.slice(0, 8)}…</p>
                <p className="text-xs text-zinc-400">{fmtDate(t.createdAt)}</p>
              </Card>
            ))}
          </div>

          <Table className="hidden md:block">
            <thead>
              <tr>
                <TH>Mã</TH>
                <TH>Order</TH>
                <TH>Loại</TH>
                <TH className="text-right">Số tiền</TH>
                <TH>Trạng thái</TH>
                <TH>Ngày</TH>
              </tr>
            </thead>
            <BoundedTableBody colSpan={6}>
              {data.data.map((t) => (
                <tr key={t.id}>
                  <TD className="font-mono text-xs">{t.id.slice(0, 10)}…</TD>
                  <TD className="font-mono text-xs">{t.orderId.slice(0, 10)}…</TD>
                  <TD>
                    <Badge tone="neutral">{t.type}</Badge>
                  </TD>
                  <TD className="text-right font-medium">{fmtPrice(t.amount)}</TD>
                  <TD>
                    <Badge tone={t.status === "COMPLETED" ? "success" : "neutral"}>{t.status}</Badge>
                  </TD>
                  <TD className="text-xs text-zinc-500">{fmtDate(t.createdAt)}</TD>
                </tr>
              ))}
            </BoundedTableBody>
          </Table>

          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={setPage} unitLabel="giao dịch" />
        </>
      )}

      <PlatformFeesSection />
    </div>
  );
}

function SettlementsTab() {
  const [data, setData] = useState<Paged<SellerSettlement> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [settlingId, setSettlingId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [status]);

  const fetchPage = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await adminFinanceApi.settlements({ page, limit: 20, status: status || undefined });
      setData(res);
    } catch (err: unknown) {
      setError(errMsg(err, "Không thể tải đối soát"));
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminFinanceApi
      .settlements({ page, limit: 20, status: status || undefined })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải đối soát"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, status]);

  const settle = async (id: string) => {
    setSettlingId(id);
    setError(null);
    try {
      await adminFinanceApi.settle(id);
      await fetchPage();
    } catch (err: unknown) {
      setError(errMsg(err, "Đối soát thất bại — chỉ READY mới chuyển sang SETTLED"));
    } finally {
      setSettlingId(null);
    }
  };

  const settleTone = (s: string): "neutral" | "success" | "warning" | "info" => {
    if (s === "SETTLED") return "success";
    if (s === "READY") return "warning";
    return "neutral";
  };

  if (loading && data == null) {
    return (
      <div className="space-y-3">
        <LoadingState label="Đang tải đối soát seller..." />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }
  if (error != null && data == null) return <ErrorState message={error} onRetry={() => void fetchPage()} />;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-48">
            <label htmlFor="settle-status" className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Trạng thái
            </label>
            <select
              id="settle-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="">Tất cả</option>
              <option value="PENDING">PENDING</option>
              <option value="READY">READY</option>
              <option value="SETTLED">SETTLED</option>
            </select>
          </div>
          <span className="pb-2 text-xs text-zinc-500">PENDING → READY → SETTLED</span>
        </div>
      </Card>

      {error != null && data != null && data.data.length > 0 && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {data == null || data.data.length === 0 ? (
        <EmptyState
          title="Chưa có đối soát"
          description="Đối soát seller được tạo khi đơn hàng thanh toán thành công và phân bổ tài chính."
          icon="🧾"
        />
      ) : (
        <>
          {/* Cards on mobile, table on desktop */}
          <div className="space-y-3 lg:hidden">
            {data.data.map((s) => (
              <Card key={s.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">Order {s.orderId.slice(0, 8)}…</p>
                  <Badge tone={settleTone(s.status)}>{s.status}</Badge>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <dt className="text-zinc-500">Gross</dt>
                  <dd className="text-right font-medium">{fmtPrice(s.grossAmount)}</dd>
                  <dt className="text-zinc-500">Giảm giá seller chịu</dt>
                  <dd className="text-right">{fmtPrice(s.sellerDiscount)}</dd>
                  <dt className="text-zinc-500">Giảm giá sàn chịu</dt>
                  <dd className="text-right">{fmtPrice(s.adminDiscount)}</dd>
                  <dt className="text-zinc-500">Phí platform</dt>
                  <dd className="text-right">{fmtPrice(s.platformFee)}</dd>
                  <dt className="font-semibold text-zinc-700 dark:text-zinc-300">Seller nhận</dt>
                  <dd className="text-right font-semibold text-emerald-600">{fmtPrice(s.sellerAmount)}</dd>
                </dl>
                {s.status === "READY" && (
                    <Button size="sm" className="mt-3 w-full" loading={settlingId === s.id} onClick={() => void settle(s.id)}>
                      Xác nhận đối soát (SETTLED)
                    </Button>
                )}
              </Card>
            ))}
          </div>

          <Table className="hidden lg:block">
            <thead>
              <tr>
                <TH>Order</TH>
                <TH className="text-right">Gross</TH>
                <TH className="text-right">Giảm giá seller chịu</TH>
                <TH className="text-right">Giảm giá sàn chịu</TH>
                <TH className="text-right">Phí platform</TH>
                <TH className="text-right">Seller nhận</TH>
                <TH>Trạng thái</TH>
                <TH>Thao tác</TH>
              </tr>
            </thead>
            <BoundedTableBody colSpan={8}>
              {data.data.map((s) => (
                <tr key={s.id}>
                  <TD className="font-mono text-xs">{s.orderId.slice(0, 10)}…</TD>
                  <TD className="text-right">{fmtPrice(s.grossAmount)}</TD>
                  <TD className="text-right">{fmtPrice(s.sellerDiscount)}</TD>
                  <TD className="text-right">{fmtPrice(s.adminDiscount)}</TD>
                  <TD className="text-right">{fmtPrice(s.platformFee)}</TD>
                  <TD className="text-right font-semibold text-emerald-600">{fmtPrice(s.sellerAmount)}</TD>
                  <TD>
                    <Badge tone={settleTone(s.status)}>{s.status}</Badge>
                  </TD>
                  <TD>
                    {s.status === "READY" ? (
                      <Button size="sm" loading={settlingId === s.id} onClick={() => void settle(s.id)}>
                        Đối soát
                      </Button>
                    ) : (
                      <span className="text-xs text-zinc-400">—</span>
                    )}
                  </TD>
                </tr>
              ))}
            </BoundedTableBody>
          </Table>

          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onChange={setPage} unitLabel="đối soát" />
        </>
      )}
    </div>
  );
}

function FinanceContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get("tab");
  const tab: FinanceTab =
    tabParam === "transactions" ? "transactions" : tabParam === "settlements" ? "settlements" : "overview";

  const setTab = useCallback(
    (next: FinanceTab) => {
      if (next === "overview") router.replace(pathname);
      else router.replace(`${pathname}?tab=${next}`);
    },
    [router, pathname],
  );

  // Overview state — cancelled-flag fetch pattern
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [overview, setOverview] = useState<AdminFinanceOverview | null>(null);
  const [ovLoading, setOvLoading] = useState(true);
  const [ovError, setOvError] = useState<string | null>(null);
  const [ovNonce, setOvNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const isCustom = period === "custom";
    if (isCustom && (!from || !to)) {
      // Wait for date range; keep last loaded data visible.
      setOvLoading(false);
      return;
    }
    setOvLoading(true);
    setOvError(null);
    void adminFinanceApi
      .overview(isCustom ? { period: "custom", from, to } : { period })
      .then((ov) => {
        if (cancelled) return;
        setOverview(ov);
        setOvLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setOvError(errMsg(err, "Không thể tải tổng quan tài chính"));
        setOvLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, from, to, ovNonce]);

  const applyCustom = () => {
    if (!from || !to) {
      setOvError("Vui lòng chọn từ ngày và đến ngày");
      return;
    }
    setOvNonce((v) => v + 1);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Tài chính"
        description="Tổng quan tài chính, giao dịch và đối soát seller — dữ liệu thực từ hệ thống."
      />

      <Tabs items={FINANCE_TABS} active={tab} onChange={(k: string) => setTab(k as FinanceTab)} />

      {tab === "overview" && (
        <OverviewTab
          overview={overview}
          loading={ovLoading}
          error={ovError}
          period={period}
          setPeriod={setPeriod}
          from={from}
          setFrom={setFrom}
          to={to}
          setTo={setTo}
          onApplyCustom={applyCustom}
          onRetry={() => setOvNonce((v) => v + 1)}
        />
      )}
      {tab === "transactions" && <TransactionsTab />}
      {tab === "settlements" && <SettlementsTab />}
    </div>
  );
}

export default function AdminFinancePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl p-6"><LoadingState label="Đang tải tài chính..." /></div>}>
      <FinanceContent />
    </Suspense>
  );
}
