"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { returnsApi, type ShopReturn } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

export default function MyReturnsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ShopReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 20;

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    setLoading(true);
    const q = { status: status || undefined, page, limit };
    void returnsApi
      .my(q)
      .then((r) => {
        setRows(r.data);
        setTotal(r.meta.total ?? 0);
        setLoading(false);
      })
      .catch((err: unknown) => {
        const msg =
          err != null && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "Lỗi tải danh sách trả hàng";
        setError(msg);
        setLoading(false);
      });
  }, [authLoading, user, router, status, page]);

  if (authLoading || loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (user == null) return null;
  if (error != null) {
    return <div className="mx-auto max-w-3xl p-6 text-sm text-rose-600">{error}</div>;
  }

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="mx-auto max-w-3xl p-6">
      <Link href="/orders" className="text-sm text-zinc-500 underline">
        ← Quay lại đơn hàng
      </Link>
      <h1 className="mt-2 text-xl font-semibold">Trả hàng của tôi</h1>

      <div className="mt-4">
        <label className="text-sm text-zinc-500">
          Lọc trạng thái
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="ml-2 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-800"
          >
            <option value="">Tất cả</option>
            <option value="REQUESTED">Yêu cầu mới</option>
            <option value="APPROVED">Đã duyệt</option>
            <option value="RECEIVED">Đã nhận hàng trả</option>
            <option value="REFUNDING">Đang hoàn tiền</option>
            <option value="COMPLETED">Hoàn tất</option>
            <option value="REJECTED">Bị từ chối</option>
            <option value="CANCELLED">Đã hủy</option>
          </select>
        </label>
      </div>

      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">Bạn chưa có yêu cầu trả hàng nào.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/returns/${r.id}`} className="font-medium underline">
                  {(r.order?.orderCode ?? "Đơn hàng")} — {r.status}
                </Link>
                <span className="text-xs text-zinc-500">{new Date(r.createdAt).toLocaleDateString("vi-VN")}</span>
              </div>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {r.shop?.name ?? ""} · {r.items?.length ?? 0} món
              </p>
              <p className="text-xs text-zinc-500">Lý do: {r.reason}</p>
              {r.refund && (
                <p className="mt-1 text-xs text-emerald-600">
                  Đã hoàn tiền: {r.refund.amount} ({r.refund.status})
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-3 py-1 disabled:opacity-40">
            Trước
          </button>
          <span>
            {page} / {totalPages}
          </span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded border px-3 py-1 disabled:opacity-40">
            Sau
          </button>
        </div>
      )}
    </div>
  );
}
