"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { checkoutApi, paymentsApi, type CheckoutSummary } from "../../lib/api";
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

export default function CheckoutPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [summary, setSummary] = useState<CheckoutSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void checkoutApi
      .prepare()
      .then((s) => {
        if (!cancelled) {
          setSummary(s);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi chuẩn bị thanh toán"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router]);

  const onPay = async () => {
    setError(null);
    setPaying(true);
    try {
      const { paymentUrl } = await paymentsApi.createVnpay();
      // Must redirect to VNPAY Sandbox — server generated the signed URL.
      window.location.href = paymentUrl;
    } catch (err: unknown) {
      setError(errMsg(err, "Không tạo được thanh toán VNPAY"));
      setPaying(false);
    }
  };

  if (authLoading || loading) {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang chuẩn bị thanh toán...</div>;
  }
  if (user == null) return null;
  if (error != null && summary == null) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <p className="text-sm text-rose-600">{error}</p>
      </div>
    );
  }
  if (summary == null) return null;

  const byShop = summary.shops;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-xl font-semibold">Thanh toán</h1>
      <p className="mt-2 text-sm text-zinc-500">
        Kiểm tra lại đơn hàng. Giá và tổng tiền do backend tính lại — không tin frontend.
      </p>

      {byShop.map((shop) => (
        <section
          key={shop.shopId}
          className="mt-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <h2 className="text-sm font-semibold">{shop.shopName}</h2>
          <ul className="mt-3 space-y-2">
            {summary.items
              .filter((i) => i.shop.id === shop.shopId)
              .map((item) => (
                <li key={item.cartItemId} className="flex gap-3 text-sm">
                  {item.product.image != null ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.product.image} alt={item.product.name} className="h-12 w-12 rounded object-cover" />
                  ) : (
                    <div className="h-12 w-12 rounded bg-zinc-100 dark:bg-zinc-900" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{item.product.name}</p>
                    <p className="text-xs text-zinc-500">
                      x{item.quantity} · {fmtPrice(item.unitPrice)} = {fmtPrice(item.lineTotal)}
                    </p>
                  </div>
                </li>
              ))}
          </ul>
          <p className="mt-2 text-right text-sm">
            Tạm tính shop: <strong className="text-rose-600">{fmtPrice(shop.subtotal)}</strong>
          </p>
        </section>
      ))}

      <div className="mt-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center justify-between text-sm">
          <span className="text-zinc-500">Số lượng</span>
          <span>{summary.itemCount}</span>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <span className="text-sm text-zinc-500">Tổng thanh toán (backend)</span>
          <span className="text-xl font-bold text-rose-600">{fmtPrice(summary.total)}</span>
        </div>
        <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-900">
          Phương thức: <strong>VNPAY</strong> (Sandbox) — không hỗ trợ COD ở Phase 4.
        </div>
        {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
        <button
          type="button"
          disabled={paying}
          onClick={() => void onPay()}
          className="mt-4 w-full rounded-full bg-zinc-900 py-2.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {paying ? "Đang tạo thanh toán..." : "Thanh toán qua VNPAY"}
        </button>
      </div>
    </div>
  );
}
