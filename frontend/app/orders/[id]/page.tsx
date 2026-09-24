"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ordersApi, type Order } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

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

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void ordersApi
      .get(id)
      .then((o) => {
        if (!cancelled) {
          setOrder(o);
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
  }, [authLoading, user, router, id]);

  const handleCancel = async () => {
    if (!confirm("Bạn có chắc muốn hủy đơn hàng này?")) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await ordersApi.cancel(id);
      setOrder(updated);
    } catch (err: unknown) {
      setError(errMsg(err, "Hủy đơn thất bại"));
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || loading) {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải đơn hàng...</div>;
  }
  if (user == null) return null;
  if (error != null && order == null) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <p className="text-sm text-rose-600">{error}</p>
        <Link href="/orders" className="mt-3 inline-block text-sm underline">
          Quay lại danh sách
        </Link>
      </div>
    );
  }
  if (order == null) return null;

  return (
    <div className="mx-auto max-w-3xl p-6">
      <Link href="/orders" className="text-sm text-zinc-500 underline">
        ← Quay lại danh sách
      </Link>
      <h1 className="mt-2 text-xl font-semibold">{order.orderCode}</h1>
      <p className="text-xs text-zinc-500">
        Shop: {order.shop?.name ?? order.shopId} · Đặt lúc: {fmtDate(order.createdAt)}
      </p>
      <p className="mt-1 text-sm">
        Trạng thái: <span className="font-semibold">{order.status}</span>
      </p>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}

      <h2 className="mt-6 font-medium">Sản phẩm</h2>
      <ul className="mt-2 space-y-2">
        {(order.items ?? []).map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-950"
          >
            <div className="min-w-0">
              <p className="font-medium">{item.productName}</p>
              <p className="text-xs text-zinc-500">
                {fmtPrice(item.unitPrice)} × {item.quantity}
              </p>
            </div>
            <p className="shrink-0 font-semibold">{fmtPrice(item.subtotal)}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex justify-between text-sm">
          <span>Tổng tiền</span>
          <span className="text-lg font-bold text-rose-600">{fmtPrice(order.totalAmount)}</span>
        </div>
      </div>

      {(order.statusHistory ?? []).length > 0 && (
        <>
          <h2 className="mt-6 font-medium">Lịch sử trạng thái</h2>
          <ol className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
            {(order.statusHistory ?? []).map((h) => (
              <li key={h.id}>
                {h.fromStatus ?? "null"} → {h.toStatus} · {fmtDate(h.createdAt)}
              </li>
            ))}
          </ol>
        </>
      )}

      {order.status === "PREPARING" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleCancel()}
          className="mt-6 rounded-full border border-rose-500 px-5 py-1.5 text-sm font-medium text-rose-600 disabled:opacity-40"
        >
          Hủy đơn hàng
        </button>
      )}
    </div>
  );
}
