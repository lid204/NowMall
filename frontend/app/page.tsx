// NowMall homepage — hero + categories + live streams + featured products.
// All sections use real APIs; empty catalogs render EmptyState (no fake data).

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, livestreamsApi, type Category, type Livestream, type Product } from "../lib/api";
import { errMsg } from "../lib/format";
import { Badge, Card, EmptyState, ErrorState, LinkButton, PageHeader, ProductCard, Skeleton } from "../components/ui";

function Hero() {
  return (
    <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-900 text-white">
      <div className="flex flex-col gap-4 px-6 py-10 sm:px-10 sm:py-14 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <Badge tone="info" className="bg-white/10 text-white">
            Sàn thương mại điện tử + livestream
          </Badge>
          <h1 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl md:text-4xl">
            Mua sắm từ nhiều shop, thanh toán VNPAY an toàn.
          </h1>
          <p className="mt-3 text-sm text-zinc-300 sm:text-base">
            Khám phá sản phẩm theo danh mục, theo dõi livestream của shop yêu thích và
            đặt hàng chỉ với vài bước.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <LinkButton href="/products" variant="secondary" size="lg">
              Mua sắm ngay
            </LinkButton>
            <LinkButton
              href="/livestreams"
              variant="outline"
              size="lg"
              className="border-white/30 text-white hover:bg-white/10 dark:border-white/30 dark:text-white"
            >
              Xem livestream
            </LinkButton>
          </div>
        </div>
        <div className="hidden shrink-0 md:block" aria-hidden="true">
          <div className="grid grid-cols-2 gap-3">
            {["🛍️", "📦", "💳", "📡"].map((e) => (
              <div key={e} className="flex h-24 w-24 items-center justify-center rounded-2xl bg-white/10 text-4xl">
                {e}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [liveStreams, setLiveStreams] = useState<Livestream[]>([]);
  const [featured, setFeatured] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [cats, live, products] = await Promise.all([
          catalogApi.categories().catch(() => [] as Category[]),
          livestreamsApi.list({ status: "LIVE" }).catch(() => [] as Livestream[]),
          catalogApi.products({ sort: "newest", limit: 8 }).catch(() => null),
        ]);
        if (cancelled) return;
        setCategories(cats);
        setLiveStreams(live);
        setFeatured(products?.data ?? []);
        setLoading(false);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(errMsg(err, "Không tải được dữ liệu trang chủ"));
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        <Skeleton className="h-56 w-full" />
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      </div>
    );
  }

  if (error != null) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Hero />
        <div className="mt-6">
          <ErrorState message={error} onRetry={() => window.location.reload()} />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
      <Hero />

      {/* Live now */}
      <section aria-label="Livestream đang diễn ra">
        <PageHeader
          title="Đang phát trực tiếp"
          description="Ghép phòng xem, bình luận và chốt sản phẩm ghim cùng shop."
          actions={
            liveStreams.length > 0 ? (
              <Link href="/livestreams" className="text-sm text-zinc-500 underline hover:text-zinc-900">
                Xem tất cả
              </Link>
            ) : undefined
          }
        />
        {liveStreams.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="Hiện chưa có livestream nào đang phát"
              description="Khi shop hoặc admin mở phiên live, bạn sẽ thấy chúng tại đây."
              icon="📡"
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {liveStreams.slice(0, 6).map((s) => (
              <Link key={s.id} href={`/livestreams/${s.id}`}>
                <Card className="p-4 transition hover:border-zinc-400">
                  <div className="flex items-center gap-2">
                    <Badge tone="error">● LIVE</Badge>
                    {s.type === "SUPER" ? (
                      <Badge tone="info">Super Live</Badge>
                    ) : (
                      <span className="text-xs text-zinc-500">{s.shop?.name ?? "Shop"}</span>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {s.title}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Categories */}
      <section aria-label="Danh mục">
        <PageHeader title="Mua theo danh mục" />
        {categories.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="Chưa có danh mục"
              description="Admin đang cập nhật danh mục sản phẩm. Bạn vẫn có thể xem toàn bộ sản phẩm."
              icon="🗂️"
              action={<LinkButton href="/products" size="sm">Xem tất cả sản phẩm</LinkButton>}
            />
          </div>
        ) : (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/products?categoryId=${c.id}`}
                className="shrink-0 rounded-full border border-zinc-300 px-4 py-2 text-sm text-zinc-700 transition hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-100 dark:hover:text-zinc-100"
              >
                {c.name}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Featured products */}
      <section aria-label="Sản phẩm nổi bật">
        <PageHeader
          title="Sản phẩm mới"
          description="Những mặt hàng vừa lên kệ trên NowMall."
          actions={
            featured.length > 0 ? (
              <Link href="/products" className="text-sm text-zinc-500 underline hover:text-zinc-900">
                Xem tất cả
              </Link>
            ) : undefined
          }
        />
        {featured.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="Chưa có sản phẩm"
              description="Các shop đang chuẩn bị hàng. Quay lại sau nhé!"
              icon="🛍️"
            />
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {featured.map((p) => (
                <ProductCard
                  key={p.id}
                  href={`/products/${p.id}`}
                  image={p.images?.[0]?.imageUrl ?? null}
                  name={p.name}
                  price={p.price}
                  subtitle={p.shop?.name}
                />
              ))}
            </div>
            <div className="mt-6 text-center">
              <LinkButton href="/products" variant="outline">
                Khám phá toàn bộ sản phẩm
              </LinkButton>
            </div>
          </>
        )}
      </section>

      {/* Trust / CTA */}
      <section aria-label="Vì sao chọn NowMall">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { t: "Thanh toán VNPAY", d: "100% đơn hàng thanh toán online qua VNPAY Sandbox, không COD.", i: "💳" },
            { t: "Giao hàng theo dõi được", d: "Trạng thái minh bạch: Chờ xử lý → Đang giao → Đã giao.", i: "📦" },
            { t: "Trả hàng & hoàn tiền", d: "Yêu cầu trả hàng trực tiếp, theo dõi hoàn tiền rõ ràng.", i: "↩️" },
          ].map((c) => (
            <Card key={c.t} className="p-5">
              <p className="text-2xl" aria-hidden="true">{c.i}</p>
              <p className="mt-2 font-medium text-zinc-900 dark:text-zinc-100">{c.t}</p>
              <p className="mt-1 text-sm text-zinc-500">{c.d}</p>
            </Card>
          ))}
        </div>
        <div className="mt-6 flex justify-center gap-2">
          <LinkButton href="/products" size="lg">Bắt đầu mua sắm</LinkButton>
          <LinkButton href="/register" variant="outline" size="lg">Tạo tài khoản</LinkButton>
        </div>
      </section>
    </div>
  );
}
