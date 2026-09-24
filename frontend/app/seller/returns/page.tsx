"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sellerReturnsApi, type ShopReturn } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const STATUSES = ["", "REQUESTED", "APPROVED", "RECEIVED", "COMPLETED", "REJECTED", "CANCELLED"];

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function SellerReturnsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ShopReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    if (user == null || user.role !== "SELLER") {
      router.replace("/login");
      return;
    }
    setLoading(true);
    void sellerReturnsApi
      .list(status ? { status } : {})
      .then((r) => {
        setRows(r.data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(errMsg(err, "Lỗi tải trả hàng"));
        setLoading(false);
      });
  }, [authLoading, user, router, status, refresh]);

  const mutate = async (id: string, action: "approve" | "reject" | "received") => {
    setBusyId(id);
    setError(null);
    setMsg(null);
    try {
      await sellerReturnsApi[action](id);
      setMsg("Cập nhật thành công.");
      setRefresh((v) => v + 1);
    } catch (err: unknown) {
      setError(errMsg(err, `Thao tác ${action} thất bại`));
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (user == null || user.role !== "SELLER") return null;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Trả hàng — Shop</h1>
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
        <p className="mt-6 text-sm text-zinc-500">Chưa có yêu cầu trả hàng nào.</p>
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
                    Khách: {r.user?.fullName ?? r.userId} · {new Date(r.createdAt).toLocaleString("vi-VN")}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">Lý do: {r.reason}</p>
                  {(r.items ?? []).length > 0 && (
                    <p className="text-xs text-zinc-500">
                      {r.items!.map((i) => `${i.orderItem?.productName ?? i.orderItemId} × ${i.quantity}`).join("; ")}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium dark:bg-zinc-800">
                  {r.status}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status === "REQUESTED" && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void mutate(r.id, "approve")}
                      className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                      Duyệt
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void mutate(r.id, "reject")}
                      className="rounded-full bg-rose-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                    >
                      Từ chối
                    </button>
                  </>
                )}
                {r.status === "APPROVED" && (
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void mutate(r.id, "received")}
                    className="rounded-full bg-amber-600 px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                  >
                    Đã nhận hàng trả
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
