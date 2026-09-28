"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { adminRefundsApi, adminReturnsApi, type Refund, type ShopReturn } from "../../../lib/api";
import { errMsg, fmtDateTime, fmtPrice } from "../../../lib/format";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  RefundStatusBadge,
  ReturnStatusBadge,
  Select,
  Skeleton,
  Tabs,
  TD,
  TH,
  useToast,
} from "../../../components/ui";

type ReturnsTab = "returns" | "refunds";

function ReturnsList({
  onToast,
}: {
  onToast: (tone: "success" | "error" | "info", msg: string) => void;
}) {
  const [rows, setRows] = useState<ShopReturn[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const LIMIT = 10;

  const fetchData = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await adminReturnsApi.list({ status: status || undefined, page, limit: LIMIT });
      setRows(res.data);
      setTotal(res.meta.total);
      setTotalPages(res.meta.totalPages);
    } catch (err: unknown) {
      setError(errMsg(err, "Không thể tải danh sách trả hàng"));
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminReturnsApi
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
        setError(errMsg(err, "Không thể tải danh sách trả hàng"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, page]);

  // reset page when status changes
  useEffect(() => {
    setPage(1);
  }, [status]);

  const complete = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await adminReturnsApi.complete(id);
      onToast("success", "Đã hoàn tất trả hàng và kích hoạt hoàn tiền");
      await fetchData();
    } catch (err: unknown) {
      const m = errMsg(err, "Hoàn tất trả hàng thất bại");
      setError(m);
      onToast("error", m);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-56">
            <Select label="Trạng thái trả hàng" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Tất cả</option>
              <option value="REQUESTED">Yêu cầu mới</option>
              <option value="APPROVED">Đã duyệt</option>
              <option value="RECEIVED">Đã nhận hàng trả</option>
              <option value="REFUNDING">Đang hoàn tiền</option>
              <option value="COMPLETED">Hoàn tất</option>
              <option value="REJECTED">Bị từ chối</option>
              <option value="CANCELLED">Đã hủy</option>
            </Select>
          </div>
          <span className="pb-2 text-xs text-zinc-500">
            {total.toLocaleString("vi-VN")} yêu cầu
            {status !== "" ? ` · ${status}` : ""}
          </span>
        </div>
      </Card>

      {error != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <>
          <LoadingState label="Đang tải yêu cầu trả hàng..." />
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
        </>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Chưa có yêu cầu trả hàng"
          description={status ? "Không có yêu cầu nào ở trạng thái này." : "Khi khách tạo yêu cầu trả hàng, danh sách sẽ xuất hiện tại đây."}
          icon="↩️"
        />
      ) : (
        <>
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {r.order?.orderCode ?? r.orderId}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      Shop: {r.shop?.name ?? r.shopId} · Khách: {r.user?.fullName ?? r.userId}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500">Lý do: {r.reason}</p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Tạo: {fmtDateTime(r.createdAt)} · Cập nhật: {fmtDateTime(r.updatedAt)}
                    </p>
                    {r.refund != null && (
                      <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        Hoàn tiền: {fmtPrice(r.refund.amount)} · {r.refund.status}
                      </span>
                    )}
                  </div>
                  <ReturnStatusBadge status={r.status} />
                </div>

                {r.items != null && r.items.length > 0 && (
                  <div className="mt-3 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-900">
                    <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{r.items.length} sản phẩm trả</p>
                    <ul className="mt-1 space-y-0.5">
                      {r.items.map((it) => (
                        <li key={it.id} className="text-xs text-zinc-600 dark:text-zinc-400">
                          {it.orderItem?.productName ?? it.orderItemId} · SL: {it.quantity}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === "RECEIVED" && (
                    <Button size="sm" variant="success" loading={busyId === r.id} onClick={() => void complete(r.id)}>
                      Hoàn tất &amp; Hoàn tiền
                    </Button>
                  )}
                  {r.status !== "RECEIVED" && r.status !== "COMPLETED" && (
                    <span className="text-xs text-zinc-400">
                      {r.status === "REQUESTED" || r.status === "PENDING"
                        ? "Chờ seller duyệt trước khi admin hoàn tất."
                        : r.status === "APPROVED"
                          ? "Chờ ghi nhận đã nhận hàng trả."
                          : r.status === "REFUNDING"
                            ? "Đang xử lý hoàn tiền."
                            : null}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="yêu cầu" />
        </>
      )}

      {error != null && rows.length > 0 && !loading && <ErrorState message={error} onRetry={() => void fetchData()} />}
    </div>
  );
}

function RefundsInline() {
  const [rows, setRows] = useState<Refund[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const LIMIT = 10;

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

  useEffect(() => {
    setPage(1);
  }, [status]);

  return (
    <div className="space-y-4">
      <Card className="p-4">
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
          <Link
            href="/admin/refunds"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300"
          >
            Mở trang Hoàn tiền riêng
          </Link>
          <span className="pb-2 text-xs text-zinc-500">{total.toLocaleString("vi-VN")} giao dịch</span>
        </div>
      </Card>

      {error != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <>
          <LoadingState label="Đang tải hoàn tiền..." />
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        </>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Chưa có giao dịch hoàn tiền"
          description={status ? "Không có giao dịch nào ở trạng thái này." : "Giao dịch hoàn tiền được tạo khi admin hoàn tất yêu cầu trả hàng ở trạng thái RECEIVED."}
          icon="💸"
          action={
            <Link href="/admin/returns" className="text-sm text-zinc-500 underline">
              Quay lại Trả hàng
            </Link>
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-[640px] border-collapse bg-white text-sm dark:bg-zinc-950">
              <thead>
                <tr>
                  <TH>Mã đơn / Hoàn tiền</TH>
                  <TH className="text-right">Số tiền</TH>
                  <TH>Trạng thái</TH>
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
                      <p className="text-xs text-zinc-500">Refund {r.id.slice(0, 8)}… · Return {r.returnId.slice(0, 8)}…</p>
                    </TD>
                    <TD className="text-right font-semibold text-rose-600">{fmtPrice(r.amount)}</TD>
                    <TD>
                      <RefundStatusBadge status={r.status} />
                    </TD>
                    <TD className="text-xs text-zinc-500">{fmtDateTime(r.createdAt)}</TD>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="giao dịch" />
        </>
      )}

      {error != null && rows.length > 0 && !loading && (
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      )}
    </div>
  );
}

export default function AdminReturnsPage() {
  const { push } = useToast();
  const [tab, setTab] = useState<ReturnsTab>("returns");

  const tabItems = [
    { key: "returns", label: "Trả hàng" },
    { key: "refunds", label: "Hoàn tiền" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Trả hàng & Hoàn tiền"
        description="Quản lý yêu cầu trả hàng của khách và theo dõi giao dịch hoàn tiền liên kết."
      />

      <Tabs items={tabItems} active={tab} onChange={(k: string) => setTab(k as ReturnsTab)} />

      {tab === "returns" ? <ReturnsList onToast={push} /> : <RefundsInline />}
    </div>
  );
}
