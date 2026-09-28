"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import Link from "next/link";
import { adminRefundsApi, type Refund } from "../../../lib/api";
import { errMsg, fmtDateTime, fmtPrice } from "../../../lib/format";
import {
  Alert,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  RefundStatusBadge,
  Select,
  Skeleton,
  Table,
  TD,
  TH,
  Tabs,
} from "../../../components/ui";

// Same visual tab shell as /admin/returns — Hoàn tiền is the active tab here.
const TAB_ITEMS = [
  { key: "returns", label: "Trả hàng", href: "/admin/returns" },
  { key: "refunds", label: "Hoàn tiền" },
];

export default function AdminRefundsPage() {
  const [rows, setRows] = useState<Refund[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const LIMIT = 10;

  useEffect(() => {
    setPage(1);
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminRefundsApi
      .list({ status: status || undefined, page, limit: LIMIT })
      .then((res) => {
        if (cancelled) return;
        setRows(res.data);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải danh sách hoàn tiền"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, page]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Trả hàng & Hoàn tiền"
        description="Giao dịch hoàn tiền liên kết với yêu cầu trả hàng đã admin hoàn tất."
      />

      <Tabs items={TAB_ITEMS} active="refunds" />

      <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-56">
            <Select label="Trạng thái hoàn tiền" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Tất cả</option>
              <option value="PENDING">Chờ xử lý</option>
              <option value="PROCESSING">Đang xử lý</option>
              <option value="COMPLETED">Đã hoàn tiền</option>
              <option value="FAILED">Thất bại</option>
              <option value="CANCELLED">Đã hủy</option>
            </Select>
          </div>
          <span className="pb-2 text-xs text-zinc-500">
            {total.toLocaleString("vi-VN")} giao dịch
            {status !== "" ? ` · ${status}` : ""}
          </span>
        </div>
      </div>

      {error != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <>
          <LoadingState label="Đang tải giao dịch hoàn tiền..." />
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Chưa có giao dịch hoàn tiền"
          description={
            status
              ? "Không có giao dịch nào ở trạng thái này."
              : "Giao dịch hoàn tiền được tạo khi admin hoàn tất yêu cầu trả hàng có trạng thái Đã nhận hàng trả."
          }
          icon="💸"
          action={
            <Link href="/admin/returns" className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300">
              Quản lý Trả hàng
            </Link>
          }
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {r.order?.orderCode ?? r.orderId}
                    </p>
                    <p className="text-xs text-zinc-500">
                      Refund {r.id.slice(0, 8)}… · Return {r.returnId.slice(0, 8)}…
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">{fmtDateTime(r.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-rose-600">{fmtPrice(r.amount)}</p>
                    <div className="mt-1">
                      <RefundStatusBadge status={r.status} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Table className="hidden md:block">
            <thead>
              <tr>
                <TH>Mã đơn / Hoàn tiền</TH>
                <TH>Trả hàng liên kết</TH>
                <TH className="text-right">Số tiền</TH>
                <TH>Trạng thái</TH>
                <TH>Lý do</TH>
                <TH>Thời gian</TH>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <TD>
                    <p className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {r.order?.orderCode ?? r.orderId}
                    </p>
                    <p className="text-xs text-zinc-500">Refund {r.id.slice(0, 8)}…</p>
                  </TD>
                  <TD className="font-mono text-xs text-zinc-500">{r.returnId.slice(0, 8)}…</TD>
                  <TD className="text-right font-semibold text-rose-600">{fmtPrice(r.amount)}</TD>
                  <TD>
                    <RefundStatusBadge status={r.status} />
                  </TD>
                  <TD className="max-w-48 truncate text-xs text-zinc-500">{r.reason ?? "—"}</TD>
                  <TD className="text-xs text-zinc-500">{fmtDateTime(r.createdAt)}</TD>
                </tr>
              ))}
            </tbody>
          </Table>

          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="giao dịch" />
        </>
      )}

      {error != null && rows.length > 0 && !loading && (
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      )}
    </div>
  );
}
