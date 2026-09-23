"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cartApi, type CartSummary } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function CartPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void cartApi
      .get()
      .then((c) => {
        if (!cancelled) {
          setCart(c);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi tải giỏ hàng"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router]);

  const refresh = async (fn: () => Promise<CartSummary>, id?: string) => {
    setError(null);
    if (id != null) setBusyId(id);
    try {
      const c = await fn();
      setCart(c);
    } catch (err: unknown) {
      setError(errMsg(err, "Thao tác thất bại"));
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || loading) {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải giỏ hàng...</div>;
  }
  if (user == null) return null;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Giỏ hàng</h1>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      {cart == null || cart.items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Giỏ hàng trống.{" "}
          <Link href="/products" className="underline">
            Tiếp tục mua sắm
          </Link>
        </div>
      ) : (
        <>
          <ul className="mt-6 space-y-3">
            {cart.items.map((item) => (
              <li
                key={item.id}
                className="flex gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
              >
                {item.product.image != null ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.product.image}
                    alt={item.product.name}
                    className="h-20 w-20 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-lg bg-zinc-100 text-xs text-zinc-400 dark:bg-zinc-900">
                    Không ảnh
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <Link href={`/products/${item.productId}`} className="font-medium underline">
                    {item.product.name}
                  </Link>
                  <p className="text-xs text-zinc-500">Shop: {item.product.shop.name}</p>
                  <p className="mt-1 text-sm font-semibold text-rose-600">
                    {fmtPrice(item.unitPrice)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        item.quantity > 1 &&
                        void refresh(() => cartApi.update(item.id, item.quantity - 1), item.id)
                      }
                      className="rounded border px-2 py-0.5 text-sm disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="min-w-8 text-center text-sm">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        void refresh(() => cartApi.update(item.id, item.quantity + 1), item.id)
                      }
                      className="rounded border px-2 py-0.5 text-sm disabled:opacity-40"
                    >
                      +
                    </button>
                    <span className="text-sm text-zinc-500">= {fmtPrice(item.lineTotal)}</span>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void refresh(() => cartApi.remove(item.id), item.id)}
                      className="ml-auto text-xs text-rose-600 underline disabled:opacity-40"
                    >
                      Xóa
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">Còn {item.available} có thể mua</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="text-sm">
              <p className="text-zinc-500">Tổng ({cart.itemCount} sản phẩm)</p>
              <p className="text-xl font-bold text-rose-600">{fmtPrice(cart.total)}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void refresh(() => cartApi.clear())}
                className="rounded-full border px-4 py-1.5 text-sm"
              >
                Xóa giỏ
              </button>
              <Link
                href="/checkout"
                className="rounded-full bg-zinc-900 px-5 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
              >
                Thanh toán
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
