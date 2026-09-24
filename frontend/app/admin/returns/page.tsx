"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { adminReturnsApi, type ShopReturn } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const STATUSES = ["", "REQUESTED", "APPROVED", "RECEIVED", "REFUNDING", "COMPLETED", "REJECTED", "CANCELLED"];

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function AdminReturnsPage() {
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState<ShopReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (authLoading || user == null || user.role !== "ADMIN") return;
    setLoading(true);
    void adminReturnsApi
      .list(status ? { status } : {})
      .then((r) => {
        setRows(r.data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(errMsg(err, "Lỗi tải danh sách trả hàng"));
        setLoading(false);
      });
  }, [authLoading, user, status, refresh]);

  const complete = async (id: string) => {
    setBusyId(id);
    setError(null);
    setMsg(null);
    try {
      await adminReturnsApi.complete(id);
      setMsg("Hoàn tất trả hàng + hoàn tiền.");
      setRefresh((v) => v + 1);
    } catch (err: unknown) {
      setError(errMsg(err, "Hoàn tất trả hàng thất bại"));
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (user == null || user.role !== "ADMIN") return null;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Trả hàng — Admin</h1>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      {msg != null && <p className="mt-3 text-sm text-emerald-600">{msg}</p>}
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
        <p className="mt-6 text-sm text-zinc-500">Chưa có yêu cầu trả hàng.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((r) => (
            <li
              key={r.id}
              className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{r.order?.orderCode ?? r.orderId}</p>
                  <p className="text-xs text-zinc-500">
                    Shop: {r.shop?.name ?? r.shopId} · Khách: {r.user?.fullName ?? r.userId}
                  </p>
                  <p className="text-xs text-zinc-500">Lý do: {r.reason}</p>
                  {r.refund && (
                    <p className="text-xs text-emerald-600">
                      Đã hoàn tiền: {r.refund.amount} ({r.refund.status})
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium dark:bg-zinc-800">
                  {r.status}
                </span>
              </div>
              {r.status === "RECEIVED" && (
                <div className="mt-3">
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void complete(r.id)}
                    className="rounded-full bg-violet-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                  >
                    Hoàn tất + Hoàn tiền
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
