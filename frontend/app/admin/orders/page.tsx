"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { adminOrdersApi, type Order, type Paged } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const STATUSES = ["", "PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "CANCELLED"];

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

export default function AdminOrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<Paged<Order> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");

  useEffect(() => {
    if (authLoading) return;
    if (user == null || user.role !== "ADMIN") {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void adminOrdersApi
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

  if (authLoading || loading) {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải đơn hàng...</div>;
  }
  if (user == null || user.role !== "ADMIN") return null;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Quản lý đơn hàng (Admin)</h1>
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
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
          <table className="w-full min-w-3xl text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-2">Mã đơn</th>
                <th className="px-4 py-2">Shop</th>
                <th className="px-4 py-2">Khách</th>
                <th className="px-4 py-2">Tổng</th>
                <th className="px-4 py-2">Trạng thái</th>
                <th className="px-4 py-2">Ngày</th>
              </tr>
            </thead>
            <tbody>
              {orders.data.map((o) => (
                <tr key={o.id} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-2 font-medium">{o.orderCode}</td>
                  <td className="px-4 py-2">{o.shop?.name ?? o.shopId}</td>
                  <td className="px-4 py-2">{o.user?.email ?? o.userId}</td>
                  <td className="px-4 py-2 font-semibold text-rose-600">
                    {fmtPrice(o.totalAmount)}
                  </td>
                  <td className="px-4 py-2">{o.status}</td>
                  <td className="px-4 py-2 text-xs text-zinc-500">{fmtDate(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
