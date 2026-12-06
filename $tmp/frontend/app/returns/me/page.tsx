"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { returnsApi, type ShopReturn } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { RETURN_STATUS_LABELS, errMsg, fmtDate, fmtPrice } from "../../../lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
  Pagination,
  RefundStatusBadge,
  ReturnStatusBadge,
  Select,
  Skeleton,
} from "../../../components/ui";

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Tất cả" },
  { value: "REQUESTED", label: "Chờ duyệt" },
  { value: "APPROVED", label: "Đã duyệt" },
  { value: "RECEIVED", label: "Đã nhận hàng trả" },
  { value: "COMPLETED", label: "Hoàn tất" },
  { value: "REJECTED", label: "Bị từ chối" },
  { value: "CANCELLED", label: "Đã hủy" },
];

export default function MyReturnsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ShopReturn[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 20;

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    void returnsApi
      .my({ status: status || undefined, page, limit })
      .then((r) => {
        if (cancelled) return;
        setRows(r.data);
        setTotal(r.meta.total ?? 0);
        setTotalPages(r.meta.totalPages ?? 1);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Lỗi tải danh sách trả hàng"));
        setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router, status, page]);

  if (authLoading || rows == null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải yêu cầu trả hàng..." />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (user == null) return null;
  if (error != null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        back={{ href: "/orders", label: "Đơn hàng" }}
        title="Trả hàng của tôi"
        description="Theo dõi yêu cầu trả hàng và trạng thái hoàn tiền."
      />

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-zinc-500">Lọc:</span>
        <Select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="w-44"
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={
            status !== ""
              ? `Không có yêu cầu ${RETURN_STATUS_LABELS[status as keyof typeof RETURN_STATUS_LABELS] ?? status}`
              : "Chưa có yêu cầu trả hàng"
          }
          description="Yêu cầu trả hàng tạo từ chi tiết đơn hàng sẽ xuất hiện tại đây."
          icon="↩️"
          action={<LinkButton href="/orders" variant="outline" size="sm">Xem đơn hàng của tôi</LinkButton>}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id}>
                <Card className="p-4 transition hover:border-zinc-400 dark:hover:border-zinc-700">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/returns/${r.id}`}
                      className="font-mono text-sm font-medium hover:underline dark:text-zinc-100"
                    >
                      {r.order?.orderCode ?? "Đơn hàng"} · {r.id.slice(0, 8)}
                    </Link>
                    <div className="flex items-center gap-2">
                      <ReturnStatusBadge status={r.status} />
                      {r.refund != null && <RefundStatusBadge status={r.refund.status} />}
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    {r.shop?.name ?? "Shop"} · {r.items?.length ?? 0} món · {fmtDate(r.createdAt)}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Lý do: {r.reason || "—"}</p>
                  {r.refund != null && (
                    <p className="mt-1 flex items-center gap-2 text-xs font-medium text-emerald-600">
                      <span>Hoàn tiền: {fmtPrice(r.refund.amount)}</span>
                      <RefundStatusBadge status={r.refund.status} />
                    </p>
                  )}
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="yêu cầu" />
        </>
      )}
    </div>
  );
}
