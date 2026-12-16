// NowMall homepage — cinematic brand experience.
// Sections: Hero → Live Now → Discover → Categories → Moments.
// All data comes from real APIs; empty catalogs render EmptyState (no fake data).

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, livestreamsApi, type Category, type Livestream, type Product } from "../lib/api";
import { Alert, EmptyState, ErrorState, LinkButton, ProductCard, Skeleton } from "../components/ui";
import { ProductPrice } from "../components/product-pricing";
import { Reveal } from "../components/motion";
import { useMagnetic, useParallax } from "../components/parallax";

/* ── Editorial section header ─────────────────────────────────────── */

function SectionHead({
  eyebrow,
  title,
  sub,
  href,
  linkLabel = "Xem tất cả",
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <Reveal className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-600">{eyebrow}</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-950 sm:text-3xl dark:text-zinc-50">
          {title}
        </h2>
        {sub != null && <p className="mt-1 max-w-xl text-sm text-zinc-500">{sub}</p>}
      </div>
      {href != null && (
        <Link
          href={href}
          className="group inline-flex items-center gap-1 text-sm text-zinc-500 transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
        >
          {linkLabel}
          <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
            →
          </span>
        </Link>
      )}
    </Reveal>
  );
}

/* ── Section 1 — Hero ─────────────────────────────────────────────── */

function Hero() {
  const words = ["SHOP", "THE", "MOMENT"];
  const mag = useMagnetic(4);
  return (
    <section className="relative overflow-hidden border-b border-zinc-200 bg-zinc-950 text-white dark:border-zinc-800">
      {/* Decorative background wash — slow Ken Burns drift */}
      <div
        aria-hidden="true"
        className="nm-kenburns pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_85%_10%,rgba(225,29,72,0.16),transparent_60%),radial-gradient(80%_60%_at_10%_100%,rgba(255,255,255,0.06),transparent_55%)]"
      />
      <div className="relative mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:flex-row lg:items-center lg:gap-16 lg:py-28">
        {/* Copy */}
        <div className="max-w-2xl">
          <p
            className="nm-hero-ink text-xs font-semibold uppercase tracking-[0.28em] text-zinc-400"
            style={{ animationDelay: "40ms" }}
          >
            NowMall · Thương mại điện tử + Livestream
          </p>
          <h1 className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-4xl font-bold leading-[0.95] tracking-tight sm:text-6xl lg:text-7xl">
            {words.map((w, i) => (
              <span
                key={w}
                className="nm-hero-ink"
                style={{ animationDelay: `${120 + i * 90}ms` }}
              >
                {w}
              </span>
            ))}
          </h1>
          <p
            className="nm-hero-ink mt-6 max-w-lg text-base leading-relaxed text-zinc-400 sm:text-lg"
            style={{ animationDelay: "420ms" }}
          >
            Khám phá sản phẩm. Xem livestream. Mua sắm theo cách mới.
          </p>
          <div
            {...mag}
            className="nm-hero-ink mt-8 inline-block"
            style={{ animationDelay: "540ms" }}
          >
            <LinkButton
              href="/products"
              size="lg"
              className="bg-white text-zinc-950 hover:bg-zinc-200 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              Khám phá sản phẩm
            </LinkButton>
          </div>
        </div>

        {/* Decorative brand composition (no product/data claims) */}
        <div className="nm-hero-media relative mx-auto hidden w-full max-w-sm lg:block" aria-hidden="true">
          <div className="relative aspect-square">
            <div className="absolute inset-6 rounded-full border border-white/10" />
            <div className="absolute inset-14 rounded-full border border-white/15" />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-7xl font-bold tracking-tighter text-white/90">NM</span>
            </div>
            <div className="absolute left-0 top-8 flex items-center gap-2 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300">
              <span className="nm-live-dot h-1.5 w-1.5 rounded-full bg-rose-500" />
              LIVE
            </div>
            <div className="absolute bottom-10 right-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300">
              VNPAY
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Section 2 — Live now ─────────────────────────────────────────── */

function LiveVisual({ large = false }: { large?: boolean }) {
  return (
    <div
      className={`relative overflow-hidden bg-zinc-950 ${large ? "h-56 sm:h-72" : "h-36"}`}
    >
      {/* Slow Ken Burns drift on the gradient field */}
      <div
        aria-hidden="true"
        className="nm-kenburns absolute inset-0 bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950"
      />
      {/* Broadcast rings — decorative only */}
      <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
        <div className="absolute h-40 w-40 rounded-full border border-white/10" />
        <div className="absolute h-64 w-64 rounded-full border border-white/5" />
        <div className="h-14 w-14 rounded-full bg-rose-500/20 blur-xl" />
      </div>
      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
        <span className="nm-live-dot h-1.5 w-1.5 rounded-full bg-white" />
        Live
      </div>
      {/* Hover overlay — metadata reveal (desktop pointer only via group-hover) */}
      <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/70 via-transparent to-transparent p-4 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
        <span className="text-xs font-medium text-white/90">Xem phiên live →</span>
      </div>
    </div>
  );
}

function LiveNow({ rows }: { rows: Livestream[] }) {
  const [first, ...rest] = rows;
  const feature = useParallax(4, 1.03);
  return (
    <section aria-label="Livestream đang diễn ra" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
      <SectionHead
        eyebrow="Live now"
        title="Những phiên mua sắm đang diễn ra"
        sub="Theo dõi trực tiếp, bình luận và chốt sản phẩm cùng shop."
        href="/livestreams"
        linkLabel="Xem tất cả live"
      />
      {rows.length === 0 ? (
        <Reveal>
          <EmptyState
            title="Hiện chưa có livestream nào đang phát"
            description="Khi shop hoặc admin mở phiên live, bạn sẽ thấy chúng tại đây."
            icon="📡"
            action={<LinkButton href="/products" variant="outline" size="sm">Xem sản phẩm</LinkButton>}
          />
        </Reveal>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Large feature live */}
          <Reveal variant="scale" className="lg:col-span-2">
            <Link
              href={`/livestreams/${first!.id}`}
              {...feature}
              className="group block overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600"
            >
              <div data-parallax className="transition-transform duration-500 group-hover:scale-[1.02]">
                <LiveVisual large />
              </div>
              <div className="p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {first!.type === "SUPER" ? (
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                      Super Live
                    </span>
                  ) : (
                    <span className="font-medium text-zinc-500">{first!.shop?.name ?? "Shop"}</span>
                  )}
                </div>
                <p className="mt-2 line-clamp-2 text-lg font-semibold leading-snug text-zinc-950 group-hover:underline dark:text-zinc-50">
                  {first!.title}
                </p>
              </div>
            </Link>
          </Reveal>

          {/* Secondary lives */}
          <div className="flex flex-col gap-4">
            {rest.slice(0, 3).map((s, i) => (
              <Reveal key={s.id} variant="up" delay={80 + i * 70} className="flex-1">
                <Link href={`/livestreams/${s.id}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600">
                  <div className="transition-transform duration-500 group-hover:scale-[1.03]">
                    <LiveVisual />
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="text-xs text-zinc-500">
                      {s.type === "SUPER" ? "Super Live" : (s.shop?.name ?? "Shop")}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm font-medium text-zinc-950 group-hover:underline dark:text-zinc-50">
                      {s.title}
                    </p>
                  </div>
                </Link>
              </Reveal>
            ))}
            {rest.length === 0 && (
              <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
                Một phiên live khác sẽ sớm xuất hiện tại đây.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/* ── Section 3 — Product discovery (alternating editorial) ────────── */

function FeatureProduct({ p, reverse }: { p: Product; reverse: boolean }) {
  const image = p.images?.[0]?.imageUrl ?? null;
  const avail = p.inventory != null ? p.inventory.quantity - p.inventory.reservedQuantity : null;
  const shot = useParallax(5, 1.03);
  return (
    <Reveal variant="mask">
      <div className="grid items-center gap-6 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-4 sm:gap-10 sm:p-6 lg:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950">
        <div className={reverse ? "lg:order-2" : undefined}>
          <Link
            href={`/products/${p.id}`}
            {...shot}
            className="group block overflow-hidden rounded-xl bg-zinc-100 dark:bg-zinc-900"
          >
            {image != null ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                data-parallax
                src={image}
                alt={p.name}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex aspect-[4/3] w-full items-center justify-center text-sm text-zinc-400">
                Không có ảnh
              </div>
            )}
          </Link>
        </div>
        <div className={reverse ? "lg:order-1 lg:pr-4" : "lg:pl-4"}>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {p.category != null && (
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-medium text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                {p.category.name}
              </span>
            )}
            {avail != null && avail > 0 && (
              <span className="text-zinc-400">Còn {avail}</span>
            )}
          </div>
          <h3 className="mt-3 text-xl font-bold leading-snug tracking-tight text-zinc-950 sm:text-2xl dark:text-zinc-50">
            {p.name}
          </h3>
          {p.shop != null && <p className="mt-1 text-sm text-zinc-500">{p.shop.name}</p>}
          {p.description != null && p.description !== "" && (
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {p.description}
            </p>
          )}
          <ProductPrice product={p} size="lg" className="mt-4" showEndsAt />
          <div className="mt-5">
            <LinkButton href={`/products/${p.id}`} variant="outline">
              Xem sản phẩm
            </LinkButton>
          </div>
        </div>
      </div>
    </Reveal>
  );
}

function Discover({ rows }: { rows: Product[] }) {
  const [a, b, ...rest] = rows;
  return (
    <section aria-label="Sản phẩm nổi bật" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
      <SectionHead
        eyebrow="Discover"
        title="Sản phẩm mới lên keref"
        sub="Những mặt hàng vừa cập bến trên NowMall."
        href="/products"
        linkLabel="Khám phá toàn bộ"
      />
      {rows.length === 0 ? (
        <Reveal>
          <EmptyState
            title="Chưa có sản phẩm"
            description="Các shop đang chuẩn bị hàng. Quay lại sau nhé!"
            icon="🛍️"
          />
        </Reveal>
      ) : (
        <div className="space-y-6">
          {a != null && <FeatureProduct p={a} reverse={false} />}
          {b != null && <FeatureProduct p={b} reverse />}
          {rest.length > 0 && (
            <Reveal delay={60}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                {rest.map((p, i) => (
                  <Reveal key={p.id} variant="scale" delay={(i % 4) * 70}>
                    <ProductCard
                      href={`/products/${p.id}`}
                      image={p.images?.[0]?.imageUrl ?? null}
                      name={p.name}
                      price={p.finalPrice}
                      originalPrice={p.price}
                      discountPercent={p.discountPercent}
                      subtitle={p.shop?.name}
                    />
                  </Reveal>
                ))}
              </div>
            </Reveal>
          )}
        </div>
      )}
    </section>
  );
}

/* ── Section 4 — Categories ───────────────────────────────────────── */

const TILE_TONES = [
  "from-rose-950 via-zinc-900 to-zinc-950",
  "from-zinc-800 via-zinc-900 to-black",
  "from-emerald-950 via-zinc-900 to-zinc-950",
  "from-sky-950 via-zinc-900 to-zinc-950",
];

function Categories({ rows }: { rows: Category[] }) {
  return (
    <section aria-label="Danh mục" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
      <SectionHead
        eyebrow="Shop by category"
        title="Mua theo danh mục"
        sub="Chọn khu vực bạn quan tâm và bắt đầu khám phá."
        href="/products"
        linkLabel="Tất cả sản phẩm"
      />
      {rows.length === 0 ? (
        <Reveal>
          <EmptyState
            title="Chưa có danh mục"
            description="Admin đang cập nhật danh mục sản phẩm. Bạn vẫn có thể xem toàn bộ sản phẩm."
            icon="🗂️"
          />
        </Reveal>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {rows.slice(0, 8).map((c, i) => (
            <Reveal key={c.id} variant="scale" delay={(i % 4) * 70}>
              <Link
                href={`/products?categoryId=${c.id}`}
                className="group relative flex aspect-square flex-col justify-end overflow-hidden rounded-2xl p-4 text-white sm:p-5"
              >
                {c.imageUrl != null && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={c.imageUrl}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 bg-gradient-to-br ${TILE_TONES[i % TILE_TONES.length]} ${c.imageUrl != null ? "opacity-70" : ""} transition-opacity duration-300 group-hover:opacity-90`}
                />
                <div aria-hidden="true" className="absolute inset-0 bg-black/0 transition-colors duration-300 group-hover:bg-black/20" />
                <div className="relative transition-transform duration-300 group-hover:-translate-y-1">
                  <p className="text-lg font-bold tracking-tight sm:text-xl">{c.name}</p>
                  {c.description != null && c.description !== "" && (
                    <p className="mt-1 line-clamp-2 text-xs text-white/70">{c.description}</p>
                  )}
                  <span aria-hidden="true" className="mt-2 inline-block text-sm text-white/60 transition-transform duration-300 group-hover:translate-x-1">
                    →
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      )}
    </section>
  );
}

/* ── Section 5 — NowMall moments (editorial) ──────────────────────── */

function Moments() {
  const notes = [
    {
      t: "Thanh toán VNPAY",
      d: "100% đơn hàng thanh toán online qua VNPAY Sandbox, không COD.",
    },
    {
      t: "Giao hàng minh bạch",
      d: "Theo dõi trạng thái từ Chờ xử lý đến Đã giao ngay trên tài khoản.",
    },
    {
      t: "Trả hàng & hoàn tiền",
      d: "Tạo yêu cầu trả hàng trực tiếp và theo dõi tiến độ hoàn tiền.",
    },
  ];
  return (
    <section aria-label="NowMall moments" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
      <div className="grid gap-4 lg:grid-cols-5">
        <Reveal variant="scale" className="lg:col-span-3">
          <div className="relative flex h-full min-h-72 flex-col justify-between overflow-hidden rounded-2xl bg-zinc-950 p-6 text-white sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_70%_at_90%_0%,rgba(225,29,72,0.18),transparent_55%)]"
            />
            <div className="relative">
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-rose-400">NowMall Moments</p>
              <p className="mt-5 max-w-md text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
                Phiên live chốt đơn.
                <br />
                Khoảnh khắc của người bán.
              </p>
            </div>
            <p className="relative mt-8 max-w-md text-sm leading-relaxed text-zinc-400">
              NowMall kết nối sản phẩm, livestream và thanh toán trong một trải nghiệm — người bán
              giới thiệu trực tiếp, người mua chốt đơn ngay trong phiên.
            </p>
          </div>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-3 lg:col-span-2 lg:grid-cols-1">
          {notes.map((n, i) => (
            <Reveal key={n.t} variant="up" delay={90 + i * 80}>
              <div className="h-full rounded-2xl border border-zinc-200 bg-white p-5 transition-colors duration-300 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600">
                <p className="font-semibold text-zinc-950 dark:text-zinc-50">{n.t}</p>
                <p className="mt-1 text-sm leading-relaxed text-zinc-500">{n.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Page ─────────────────────────────────────────────────────────── */

export default function Home() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [liveStreams, setLiveStreams] = useState<Livestream[]>([]);
  const [featured, setFeatured] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cats, live, products] = await Promise.allSettled([
        catalogApi.categories(),
        livestreamsApi.list({ status: "LIVE" }),
        catalogApi.products({ sort: "newest", limit: 8 }),
      ]);
      if (cancelled) return;
      const failures: string[] = [];
      if (cats.status === "fulfilled") setCategories(cats.value);
      else failures.push("danh mục");
      if (live.status === "fulfilled") setLiveStreams(live.value);
      else failures.push("livestream");
      if (products.status === "fulfilled") setFeatured(products.value.data ?? []);
      else failures.push("sản phẩm");
      // A failed request is not an empty catalog: only report a page-level
      // error when every section failed, otherwise show a partial warning.
      if (failures.length === 3) {
        setFatalError(true);
        setError("Không tải được dữ liệu trang chủ. Vui lòng kiểm tra kết nối và thử lại.");
      } else if (failures.length > 0) {
        setFatalError(false);
        setError(`Không tải được ${failures.join(", ")}. Một số nội dung có thể không đầy đủ.`);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {/* Hero renders immediately — usable before data arrives */}
      <Hero />

      {loading && (
        <div className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6">
          <Skeleton className="h-40 w-full" />
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-64 w-full lg:col-span-2" />
            <Skeleton className="h-64 w-full" />
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square" />
            ))}
          </div>
        </div>
      )}

      {!loading && fatalError && (
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <ErrorState message={error ?? "Không tải được dữ liệu trang chủ."} onRetry={() => window.location.reload()} />
        </div>
      )}

      {!loading && !fatalError && (
        <>
          {error != null && (
            <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
              <Alert tone="error">{error}</Alert>
            </div>
          )}
          <LiveNow rows={liveStreams} />
          <Discover rows={featured} />
          <Categories rows={categories} />
          <Moments />
        </>
      )}
    </>
  );
}
