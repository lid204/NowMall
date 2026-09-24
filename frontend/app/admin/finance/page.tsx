"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminFinanceApi, type AdminFinanceOverview, type FinancialTransaction, type PlatformFeeRow, type SellerSettlement, type Paged } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const PERIODS = [
  { key: "today", label: "Hôm nay" },
  { key: "7d", label: "7 ngày" },
  { key: "30d", label: "30 ngày" },
  { key: "custom", label: "Tùy chọn" },
] as const;

type PeriodKey = (typeof PERIODS)[number]["key"];

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("vi-VN");
  } catch {
    return iso;
  }
}

function KpiCard(props: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      <p className="text-xs text-zinc-500">{props.label}</p>
      <p className="mt-1 text-lg font-semibold">{props.value}</p>
      {props.sub != null && <p className="text-xs text-zinc-400">{props.sub}</p>}
    </div>
  );
}

export default function AdminFinancePage() {
  const { user, loading } = useAuth();
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [overview, setOverview] = useState<AdminFinanceOverview | null>(null);
  const [txns, setTxns] = useState<Paged<FinancialTransaction> | null>(null);
  const [fees, setFees] = useState<Paged<PlatformFeeRow> | null>(null);
  const [settlements, setSettlements] = useState<Paged<SellerSettlement> | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "blocked" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const fetchData = async (p: PeriodKey) => {
    setState("loading");
    setError(null);
    try {
      const params: Record<string, string> = { period: p };
      if (p === "custom") {
        if (!from || !to) {
          setError("Vui lòng chọn từ ngày và đến ngày");
          setState("error");
          return;
        }
        params.from = from;
        params.to = to;
      }
      const [ov, t, f, s] = await Promise.all([
        adminFinanceApi.overview(params),
        adminFinanceApi.transactions({ page: 1, limit: 20 }),
        adminFinanceApi.fees({ page: 1, limit: 20 }),
        adminFinanceApi.settlements({ page: 1, limit: 20 }),
      ]);
      setOverview(ov);
      setTxns(t);
      setFees(f);
      setSettlements(s);
      setState("ready");
    } catch (err) {
      const message = err != null && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Lỗi tải dữ liệu";
      setError(message);
      setState("error");
    }
  };

  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "ADMIN") {
      setState("blocked");
      return;
    }
    if (period !== "custom") void fetchData(period);
  }, [loading, user, period]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || state === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải dữ liệu tài chính...</div>;
  }

  if (state === "blocked") {
    return (
      <div className="p-8 text-center text-sm">
        Chỉ <span className="font-medium">ADMIN</span> mới xem trang này.{" "}
        <Link href="/login" className="underline">Đăng nhập</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Tài chính — Admin</h1>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPeriod(p.key)}
            className={`rounded-full px-3 py-1 text-xs ${
              period === p.key
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
            }`}
          >
            {p.label}
          </button>
        ))}
        {period === "custom" && (
          <div className="flex items-center gap-2">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 text-xs dark:border-zinc-700" />
            <span className="text-xs text-zinc-400">đến</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 text-xs dark:border-zinc-700" />
            <button type="button" onClick={() => void fetchData("custom")} className="rounded-full bg-zinc-900 px-4 py-1 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">Áp dụng</button>
          </div>
        )}
      </div>

      {state === "error" && error != null && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-600 dark:border-rose-900 dark:bg-rose-950">
          {error}
          <button type="button" onClick={() => void fetchData(period)} className="ml-3 underline">Thử lại</button>
        </div>
      )}

      {overview != null && (
        <>
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Tổng tiền hàng (gross)" value={fmtPrice(overview.finance.grossProductAmount)} sub={overview.period.preset} />
            <KpiCard label="Tổng khách trả" value={fmtPrice(overview.finance.customerPaid)} />
            <KpiCard label="Phí sàn (platform fee)" value={fmtPrice(overview.finance.platformFee)} />
            <KpiCard label="Đối soát seller" value={fmtPrice(overview.finance.sellerSettlement)} />
            <KpiCard label="Chi phí admin (khuyến mãi)" value={fmtPrice(overview.finance.adminExpense)} sub="Discount ADMIN bearer" />
            <KpiCard label="Tài trợ ship (NowMall)" value={fmtPrice(overview.finance.shippingSubsidy)} sub="Freeship subsidy" />
            <KpiCard label="Tổng giao dịch (FinancialTxn)" value={String(overview.financeCounts.financeTxns)} />
            <KpiCard label="Settlement trạng thái" value={`PENDING:${overview.settlementsByStatus.PENDING ?? 0} / READY:${overview.settlementsByStatus.READY ?? 0} / SETTLED:${overview.settlementsByStatus.SETTLED ?? 0}`} />
          </section>

          {overview.series.length > 0 && (
            <section className="mt-6">
              <h2 className="text-sm font-semibold">Doanh thu theo ngày</h2>
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr><th className="px-4 py-2">Ngày</th><th className="px-4 py-2">Doanh thu</th></tr>
                  </thead>
                  <tbody>
                    {overview.series.map((row) => (
                      <tr key={row.date} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2">{fmtDate(row.date)}</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(row.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="mt-6">
            <h2 className="text-sm font-semibold">Tài chính chi tiết theo ngày — reconciliation / bearer</h2>
            {Object.entries(overview.transactionsByType).length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Chưa có giao dịch tài chính.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr><th className="px-4 py-2">Loại giao dịch</th><th className="px-4 py-2">Tổng</th><th className="px-4 py-2">Số lượng</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(overview.transactionsByType).map(([type, stat]) => (
                      <tr key={type} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2">{type}</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(stat.sum)}</td>
                        <td className="px-4 py-2">{stat.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Financial Transactions */}
          <section className="mt-6">
            <h2 className="text-sm font-semibold">Giao dịch tài chính (FinancialTransaction — idempotent)</h2>
            {txns == null || txns.data.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Chưa có giao dịch tài chính.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr><th className="px-4 py-2">ID</th><th className="px-4 py-2">Order</th><th className="px-4 py-2">Loại</th><th className="px-4 py-2">Số tiền</th><th className="px-4 py-2">Trạng thái</th></tr>
                  </thead>
                  <tbody>
                    {txns.data.map((t) => (
                      <tr key={t.id} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2 text-xs">{t.id.slice(0, 10)}…</td>
                        <td className="px-4 py-2 text-xs">{t.orderId.slice(0, 10)}…</td>
                        <td className="px-4 py-2">{t.type}</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(t.amount)}</td>
                        <td className="px-4 py-2">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Platform Fees */}
          <section className="mt-6">
            <h2 className="text-sm font-semibold">Phí sàn (Platform Fee — calculationBase = sellerGross)</h2>
            {fees == null || fees.data.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Chưa có dữ liệu phí sàn.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr><th className="px-4 py-2">Order</th><th className="px-4 py-2">Báo giá sàn (base)</th><th className="px-4 py-2">Tỷ lệ</th><th className="px-4 py-2">Phí sàn</th></tr>
                  </thead>
                  <tbody>
                    {fees.data.map((f) => (
                      <tr key={f.id} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2 text-xs">{f.orderId.slice(0, 10)}…</td>
                        <td className="px-4 py-2">{fmtPrice(f.calculationBase)}</td>
                        <td className="px-4 py-2">{(Number(f.feeRate) * 100).toFixed(2)}%</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(f.feeAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Seller Settlements */}
          <section className="mt-6">
            <h2 className="text-sm font-semibold">Đối soát seller (Settlement: PENDING → READY → SETTLED)</h2>
            {settlements == null || settlements.data.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Chưa có dữ liệu đối soát.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr><th className="px-4 py-2">Order</th><th className="px-4 py-2">Gross</th><th className="px-4 py-2">Giảm giá Seller</th><th className="px-4 py-2">Giảm Admin</th><th className="px-4 py-2">Phí sàn</th><th className="px-4 py-2">Seller nhận</th><th className="px-4 py-2">Trạng thái</th></tr>
                  </thead>
                  <tbody>
                    {settlements.data.map((s) => (
                      <tr key={s.id} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2 text-xs">{s.orderId.slice(0, 10)}…</td>
                        <td className="px-4 py-2">{fmtPrice(s.grossAmount)}</td>
                        <td className="px-4 py-2">{fmtPrice(s.sellerDiscount)}</td>
                        <td className="px-4 py-2">{fmtPrice(s.adminDiscount)}</td>
                        <td className="px-4 py-2">{fmtPrice(s.platformFee)}</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(s.sellerAmount)}</td>
                        <td className="px-4 py-2">{s.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Multi-shop & reconciliation note */}
          <section className="mt-6 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
            <h2 className="text-sm font-semibold">Lưu ý tài chính</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-500">
              <li>1 Payment → N Order (multi-shop) · tài chính trên từng Order, cấm apply toàn bộ Payment cho mọi Seller</li>
              <li>SellerGross = productAmount − sellerDiscount (không trừ ADMIN discount)</li>
              <li>PlatformFee = sellerGross × PLATFORM_FEE_RATE (mặc định 5%) — không phải lợi nhuận toàn bộ</li>
              <li>CustomerPaid = productAmount − sellerDiscount − adminDiscount + shippingFee − shippingDiscount</li>
              <li>Freeship NowMall tài trợ: customerShippingPaid = shippingFee − shippingDiscount (seller không bị trừ)</li>
              <li>Tài chính chỉ sinh khi Payment SUCCESS — không tạo khi PENDING/FAILED/CANCELLED</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
