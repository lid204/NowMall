"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ordersApi, type Order, type Paged } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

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

export default function OrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [orders, setOrders] = useState<Paged<Order> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void ordersApi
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
  if (user == null) return null;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Đơn hàng của tôi</h1>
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
        <div className="mt-6 rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Chưa có đơn hàng nào.{" "}
          <Link href="/products" className="underline">
            Tiếp tục mua sắm
          </Link>
        </div>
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
                    Shop: {o.shop?.name ?? o.shopId} · {fmtDate(o.createdAt)}
                  </p>
                </div>
                <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium dark:bg-zinc-800">
                  {o.status}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-rose-600">{fmtPrice(o.totalAmount)}</p>
                <Link href={`/orders/${o.id}`} className="text-sm underline">
                  Xem chi tiết
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
