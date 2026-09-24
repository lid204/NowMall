"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { adminRefundsApi, type Refund } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const STATUSES = ["", "PENDING", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"];

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

export default function AdminRefundsPage() {
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState<Refund[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (authLoading || user == null || user.role !== "ADMIN") return;
    setLoading(true);
    void adminRefundsApi
      .list(status ? { status } : {})
      .then((r) => {
        setRows(r.data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(errMsg(err, "Lỗi tải danh sách hoàn tiền"));
        setLoading(false);
      });
  }, [authLoading, user, status]);

  if (authLoading || loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (user == null || user.role !== "ADMIN") return null;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Hoàn tiền — Admin</h1>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1 text-xs ${
              status === s
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
            }`}
          >
            {s === "" ? "Tất cả" : s}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">Chưa có giao dịch hoàn tiền.</p>
      ) : (
        <table className="mt-6 w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-zinc-500">
              <th className="pb-2">Mã đơn</th>
              <th className="pb-2">Số tiền</th>
              <th className="pb-2">Trạng thái</th>
              <th className="pb-2">Thời gian</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-2">
                  <p className="font-medium">{r.order?.orderCode ?? r.orderId}</p>
                  <p className="text-xs text-zinc-500">Refund: {r.id.slice(0, 8)}...</p>
                </td>
                <td className="py-2 font-medium text-rose-600">{fmtPrice(r.amount)}</td>
                <td className="py-2">
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs dark:bg-zinc-800">
                    {r.status}
                  </span>
                </td>
                <td className="py-2 text-xs text-zinc-500">
                  {new Date(r.createdAt).toLocaleString("vi-VN")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
