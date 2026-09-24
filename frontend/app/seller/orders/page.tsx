"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sellerOrdersApi, type Order, type Paged } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const STATUSES = ["", "PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "CANCELLED"];
const NEXT_STATUS: Record<string, string[]> = {
  PREPARING: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPING"],
  SHIPPING: ["ARRIVED"],
  ARRIVED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

function fmtDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString("vi-VN");
  } catch {
    return dateStr;
  }
}

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function SellerOrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<Paged<Order> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Order | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (user == null || user.role !== "SELLER") {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void sellerOrdersApi
      .list(status ? { status } : {})
      .then((o) => {
        if (!cancelled) {
          setOrders(o);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi tải đơn hàng"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router, status]);

  const refreshDetail = async (id: string) => {
    setSelectedId(id);
    setDetail(null);
    try {
      const d = await sellerOrdersApi.get(id);
      setDetail(d);
    } catch (err: unknown) {
      setError(errMsg(err, "Lỗi tải chi tiết"));
    }
  };

  const updateStatus = async (id: string, next: string) => {
    setBusyId(id);
    setError(null);
    try {
      const updated = await sellerOrdersApi.updateStatus(id, next);
      setOrders((prev) =>
        prev == null
          ? prev
          : { ...prev, data: prev.data.map((o) => (o.id === id ? updated : o)) },
      );
      if (selectedId === id) setDetail(updated);
    } catch (err: unknown) {
      setError(errMsg(err, "Cập nhật trạng thái thất bại"));
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || loading) {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải đơn hàng...</div>;
  }
  if (user == null || user.role !== "SELLER") return null;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Đơn hàng của shop</h1>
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
      {orders == null || orders.data.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">Chưa có đơn hàng nào.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {orders.data.map((o) => (
            <li
              key={o.id}
              className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{o.orderCode}</p>
                  <p className="text-xs text-zinc-500">
                    Khách: {o.user?.fullName ?? o.userId} · {fmtDate(o.createdAt)}
                  </p>
                </div>
                <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium dark:bg-zinc-800">
                  {o.status}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refreshDetail(o.id)}
                    className="text-sm underline"
                  >
                    Chi tiết
                  </button>
                  {(NEXT_STATUS[o.status] ?? []).map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={busyId === o.id}
                      onClick={() => void updateStatus(o.id, next)}
                      className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      → {next}
                    </button>
                  ))}
                </div>
              </div>
              {selectedId === o.id && detail != null && (
                <ul className="mt-3 space-y-1 border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
                  {(detail.items ?? []).map((item) => (
                    <li key={item.id} className="flex justify-between gap-2">
                      <span>
                        {item.productName} × {item.quantity}
                      </span>
                      <span className="font-medium">{fmtPrice(item.subtotal)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
