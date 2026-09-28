"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { checkoutApi, paymentsApi, type CheckoutSummary } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { errMsg, fmtPrice } from "../../lib/format";
import { Alert, Button, Card, EmptyState, ErrorState, LoadingState } from "../../components/ui";

function MoneyRow({
  label,
  value,
  tone = "neutral",
  emphasized = false,
}: {
  label: string;
  value: string;
  tone?: "neutral" | "success" | "danger";
  emphasized?: boolean;
}) {
  const cls =
    tone === "success"
      ? "text-emerald-600"
      : tone === "danger"
        ? "text-rose-600"
        : emphasized
          ? "text-zinc-900 dark:text-zinc-50"
          : "text-zinc-600 dark:text-zinc-400";
  return (
    <div className="flex items-center justify-between gap-2 py-2 text-sm">
      <span className={cls}>{label}</span>
      <span className={emphasized ? `text-lg font-bold ${cls}` : `font-medium ${cls}`}>{value}</span>
    </div>
  );
}

function isZero(str?: string): boolean {
  if (str == null) return true;
  const n = Number(str);
  return Number.isNaN(n) || n === 0;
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
      window.location.href = paymentUrl;
    } catch (err: unknown) {
      setError(errMsg(err, "Không tạo được thanh toán VNPAY"));
      setPaying(false);
    }
  };

  if (authLoading || loading) return <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6"><LoadingState label="Đang chuẩn bị thanh toán..." /></div>;
  if (user == null) return null;
  if (error != null && summary == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center">
          <Link href="/cart" className="text-sm text-zinc-500 underline hover:text-zinc-900">
            Quay lại giỏ hàng
          </Link>
        </div>
      </div>
    );
  }
  if (summary == null) return null;
  if (summary.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <EmptyState
          title="Giỏ hàng trống"
          description="Thêm sản phẩm trước khi thanh toán."
          action={<Link href="/products" className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">Tiếp tục mua sắm</Link>}
        />
      </div>
    );
  }

  const sellerDiscount = summary.sellerDiscountAmount;
  const adminDiscount = summary.adminDiscountAmount;
  const shippingFee = summary.shippingFee;
  const shippingDiscount = summary.shippingDiscountAmount;
  const total = summary.customerPaidAmount ?? summary.total;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Thanh toán</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Nhấn nút thanh toán để chuyển sang VNPAY Sandbox.
      </p>

      {summary.shops.map((shop) => {
        const shopItems = summary.items.filter((i) => i.shop.id === shop.shopId);
        return (
          <Card key={shop.shopId} className="mt-4 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{shop.shopName}</h2>
              <span className="text-xs text-zinc-500">{shopItems.length} sản phẩm</span>
            </div>
            <ul className="mt-3 space-y-2">
              {shopItems.map((item) => (
                <li key={item.cartItemId} className="flex gap-3 py-2">
                  {item.product.image != null ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.product.image} alt={item.product.name} className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-[10px] text-zinc-400 dark:bg-zinc-900">
                      Không ảnh
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.product.name}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">x{item.quantity} · {fmtPrice(item.unitPrice)}</p>
                  </div>
                  <span className="shrink-0 text-sm font-medium">{fmtPrice(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
              <span className="text-zinc-500">Tạm tính shop</span>
              <span className="font-semibold text-rose-600">{fmtPrice(shop.subtotal)}</span>
            </div>
            {shop.sellerDiscount != null && !isZero(shop.sellerDiscount) && (
              <div className="flex items-center justify-between text-xs text-emerald-600">
                <span>Giảm giá người bán</span>
                <span>−{fmtPrice(shop.sellerDiscount)}</span>
              </div>
            )}
            {shop.shippingFee != null && (
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Phí vận chuyển</span>
                <span>{isZero(shop.shippingFee) ? "Miễn phí" : fmtPrice(shop.shippingFee)}</span>
              </div>
            )}
          </Card>
        );
      })}

      <Card className="mt-4 p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tổng kết thanh toán</h2>
        <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-900">
          <MoneyRow label={`Tạm tính (${summary.itemCount} sản phẩm)`} value={fmtPrice(summary.subtotal ?? summary.productAmount ?? "0")} />
          {sellerDiscount != null && !isZero(sellerDiscount) && (
            <MoneyRow label="Giảm giá người bán" value={`−${fmtPrice(sellerDiscount)}`} tone="success" />
          )}
          {adminDiscount != null && !isZero(adminDiscount) && (
            <MoneyRow label="Giảm giá từ sàn" value={`−${fmtPrice(adminDiscount)}`} tone="success" />
          )}
          {shippingFee != null && (
            <MoneyRow
              label="Phí vận chuyển"
              value={isZero(shippingFee) ? "Miễn phí" : fmtPrice(shippingFee)}
              tone={isZero(shippingFee) ? "success" : "neutral"}
            />
          )}
          {shippingDiscount != null && !isZero(shippingDiscount) && (
            <MoneyRow label="Mã freeship đã áp dụng" value={`−${fmtPrice(shippingDiscount)}`} tone="success" />
          )}
          <div className="flex items-center justify-between py-3">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tổng thanh toán</span>
            <span className="text-xl font-bold text-rose-600">{fmtPrice(total)}</span>
          </div>
        </div>

        <div className="mt-3 rounded-lg bg-zinc-50 px-3 py-2.5 text-sm dark:bg-zinc-900">
          Phương thức: <span className="font-semibold">VNPAY</span> (Sandbox)
        </div>

        <Alert tone="info">
          <p className="font-medium">Chỉ chấp nhận thanh toán online qua VNPAY ở giai đoạn này.</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Không áp dụng COD. Bạn sẽ được chuyển đến cổng VNPAY Sandbox.</p>
        </Alert>

        {error != null && (
          <div className="mt-3">
            <Alert tone="error">{error}</Alert>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2">
          <Button loading={paying} onClick={() => void onPay()} size="lg" className="w-full">
            Thanh toán qua VNPAY
          </Button>
          <Link
            href="/cart"
            className="rounded-xl border border-zinc-300 px-4 py-2.5 text-center text-sm text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            Quay lại giỏ hàng
          </Link>
        </div>
      </Card>
    </div>
  );
}
