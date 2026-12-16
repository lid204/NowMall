"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cartApi, type CartSummary } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { errMsg, fmtPrice } from "../../lib/format";
import { Alert, Button, Card, EmptyState, ErrorState, LinkButton, LoadingState, PageHeader, Skeleton } from "../../components/ui";

export default function CartPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  // Monotonic mutation id — only the latest whole-cart response may commit.
  const mutationSeq = useRef(0);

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
    const seq = ++mutationSeq.current;
    try {
      const c = await fn();
      if (seq === mutationSeq.current) setCart(c);
    } catch (err: unknown) {
      setError(errMsg(err, "Thao tác thất bại"));
    } finally {
      if (id != null && seq === mutationSeq.current) setBusyId(null);
    }
  };

  const clearCart = async () => {
    setClearing(true);
    const seq = ++mutationSeq.current;
    try {
      const c = await cartApi.clear();
      if (seq === mutationSeq.current) setCart(c);
    } catch (err: unknown) {
      setError(errMsg(err, "Xóa giỏ hàng thất bại"));
    } finally {
      setClearing(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-3 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải giỏ hàng..." />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (user == null) return null;

  const byShop = new Map<string, { name: string; items: CartSummary["items"] }>();
  if (cart != null) {
    for (const item of cart.items) {
      const g = byShop.get(item.product.shop.name) ?? { name: item.product.shop.name, items: [] };
      g.items.push(item);
      byShop.set(item.product.shop.name, g);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader title="Giỏ hàng" description="Kiểm tra số lượng rồi tiến hành thanh toán VNPAY." />

      {error != null && (
        <Alert tone="error">{error}</Alert>
      )}

      {cart == null && error != null && (
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      )}

      {cart == null && error == null && (
        <ErrorState message="Không tải được giỏ hàng." onRetry={() => window.location.reload()} />
      )}

      {cart != null && cart.items.length === 0 && (
        <EmptyState
          title="Giỏ hàng trống"
          description="Thêm sản phẩm yêu thích để bắt đầu mua sắm trên NowMall."
          icon="🛒"
          action={<LinkButton href="/products">Tiếp tục mua sắm</LinkButton>}
        />
      )}

      {cart != null && cart.items.length > 0 && (
        <>
          <div className="space-y-4">
            {[...byShop.values()].map((group) => (
              <Card key={group.name} className="overflow-hidden rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-6">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">🏪 {group.name}</p>
                <ul className="mt-3 space-y-3">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                      {item.product.image != null ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.product.image}
                          alt={item.product.name}
                          className="h-20 w-20 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-xs text-zinc-400 dark:bg-zinc-900">
                          Không ảnh
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <Link href={`/products/${item.productId}`} className="line-clamp-2 font-medium hover:underline">
                          {item.product.name}
                        </Link>
                        <p className="mt-0.5 text-sm font-semibold text-rose-600">
                          {fmtPrice(item.unitPrice)}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            aria-label="Giảm số lượng"
                            disabled={busyId != null || clearing || item.quantity <= 1}
                            onClick={() =>
                              item.quantity > 1 &&
                              void refresh(() => cartApi.update(item.id, item.quantity - 1), item.id)
                            }
                            className="h-8 w-8 rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
                          >
                            −
                          </button>
                          <span className="min-w-8 text-center text-sm" aria-live="polite">
                            {busyId === item.id ? "…" : item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Tăng số lượng"
                            disabled={busyId != null || clearing}
                            onClick={() =>
                              void refresh(() => cartApi.update(item.id, item.quantity + 1), item.id)
                            }
                            className="h-8 w-8 rounded-lg border border-zinc-300 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
                          >
                            +
                          </button>
                          <span className="text-sm text-zinc-500">= {fmtPrice(item.lineTotal)}</span>
                          <button
                            type="button"
                            disabled={busyId != null || clearing}
                            onClick={() => void refresh(() => cartApi.remove(item.id), item.id)}
                            className="ml-auto text-xs text-rose-600 underline hover:text-rose-700 disabled:opacity-40"
                          >
                            Xóa
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">Còn {item.available} có thể mua</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>

          <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm">
                <p className="text-zinc-500">Tổng ({cart.itemCount} sản phẩm)</p>
                <p className="text-2xl font-bold text-rose-600">{fmtPrice(cart.total)}</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Phí vận chuyển và khuyến mãi áp dụng ở bước thanh toán.
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" loading={clearing} disabled={busyId != null} onClick={() => void clearCart()}>
                  Xóa giỏ
                </Button>
                <LinkButton href="/checkout" size="md">
                  Thanh toán
                </LinkButton>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
