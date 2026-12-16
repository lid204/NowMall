"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, type Product, type Shop } from "../../../lib/api";
import { errMsg } from "../../../lib/format";
import { EmptyState, ErrorState, LoadingState, PageHeader, ProductCard, Skeleton } from "../../../components/ui";

export default function ShopDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([catalogApi.shopById(id), catalogApi.shopProducts(id, { limit: 50 })])
      .then(([s, p]) => {
        if (cancelled) return;
        setShop(s);
        setProducts(p.data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không tìm thấy shop"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải shop..." />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[3/4]" />
          ))}
        </div>
      </div>
    );
  }

  if (error != null || shop == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState
          message={error ?? "Không tìm thấy shop."}
          onRetry={() => window.location.reload()}
        />
        <div className="mt-4 text-center">
          <Link href="/shops" className="text-sm text-zinc-500 underline hover:text-zinc-900">
            ← Quay lại danh sách shop
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <PageHeader back={{ href: "/shops", label: "Tất cả shop" }} title={shop.name} description={shop.description ?? `Shop trên NowMall · /${shop.slug}`} />

      <section className="relative overflow-hidden rounded-[2rem] border border-zinc-200/80 bg-gradient-to-br from-white via-amber-50/50 to-rose-50/60 p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:from-zinc-950 dark:via-zinc-900 dark:to-rose-950/20">
      <div className="flex items-center gap-4">
        {shop.logo != null && shop.logo !== "" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shop.logo} alt={shop.name} className="h-16 w-16 rounded-2xl object-cover" />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-zinc-900 text-xl font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
            {shop.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm text-zinc-500">
            {shop.status === "ACTIVE" ? "● Đang hoạt động" : shop.status === "PENDING" ? "◷ Chờ duyệt" : "■ Tạm khóa"}
          </p>
          <p className="mt-1 text-sm text-zinc-500">{products.length} sản phẩm đang hiển thị.</p>
        </div>
      </div>
      </section>

      <section aria-label={`Sản phẩm của ${shop.name}`}>
        <PageHeader title="Sản phẩm của shop" />
        {products.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="Shop chưa có sản phẩm"
              description="Các sản phẩm đang chờ shop đăng bán sẽ xuất hiện tại đây."
              icon="🛍️"
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard
                key={p.id}
                href={`/products/${p.id}`}
                image={p.images?.[0]?.imageUrl ?? null}
                name={p.name}
                price={p.finalPrice}
                originalPrice={p.price}
                discountPercent={p.discountPercent}
                stockLabel={
                  p.inventory != null
                    ? `Còn ${p.inventory.quantity - p.inventory.reservedQuantity}`
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
