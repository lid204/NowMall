// NowMall homepage — cinematic brand experience.
// Sections: Hero → Live Now → Discover → Categories → Moments.
// All data comes from real APIs; empty catalogs render EmptyState (no fake data).

"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { catalogApi, cartApi, livestreamsApi, type Category, type Livestream, type Product, type Shop } from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { errMsg, fmtPrice } from "../lib/format";
import { Alert, Badge, Button, EmptyState, ErrorState, LinkButton, ProductCard, Skeleton, useToast } from "../components/ui";
import { ProductPrice, hasActiveDiscount } from "../components/product-pricing";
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

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false);
}

const HERO_SLIDE_COUNT = 5;
const HERO_AUTOPLAY_MS = 4500;

function HeroOfferCard({ product }: { product: Product }) {
  const discounted = hasActiveDiscount(product);
  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6E6E73]">Ưu đãi đang có</p>
      <h3 className="mt-1.5 line-clamp-2 text-lg font-semibold leading-snug tracking-tight text-[#1D1D1F] sm:text-xl">
        {product.name}
      </h3>
      {product.shop?.name != null && product.shop.name !== "" && (
        <p className="mt-1 text-xs text-[#6E6E73]">{product.shop.name}</p>
      )}
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-2xl font-bold tracking-tight text-rose-600">{fmtPrice(product.finalPrice)}</span>
        {discounted && (
          <>
            <span className="text-sm text-[#6E6E73] line-through decoration-[#6E6E73]/70">
              {fmtPrice(product.price)}
            </span>
            <span className="inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold leading-none text-white">
              -{product.discountPercent}%
            </span>
          </>
        )}
      </div>
    </>
  );
}

function Hero({ rows, loading }: { rows: Product[]; loading: boolean }) {
  const mag = useMagnetic(4);
  const prefersReducedMotion = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const withImage = rows.filter((product) => Boolean(product.images?.[0]?.imageUrl));
  const withoutImage = rows.filter((product) => !product.images?.[0]?.imageUrl);
  const slides = [...withImage, ...withoutImage].slice(0, HERO_SLIDE_COUNT);
  const active = slides.length > 0 ? index % slides.length : 0;

  useEffect(() => {
    if (slides.length < 2 || paused || prefersReducedMotion) return undefined;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, HERO_AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [slides.length, active, paused, prefersReducedMotion]);

  const goTo = (next: number) => {
    if (slides.length === 0) return;
    setIndex(((next % slides.length) + slides.length) % slides.length);
  };

  const handleFocus = () => setPaused(true);
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
  };

  return (
    <section className="relative isolate overflow-hidden bg-[#f4f1ec] text-zinc-950 dark:bg-zinc-950 dark:text-white">
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(70%_90%_at_88%_15%,rgba(190,24,93,0.12),transparent_65%)]" />
      <div className="relative mx-auto grid min-h-[520px] max-w-7xl items-center gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:min-h-[620px] lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:py-24">
        <div className="relative z-10 max-w-2xl">
          <p className="nm-hero-ink text-xs font-semibold uppercase tracking-[0.3em] text-rose-700 dark:text-rose-300" style={{ animationDelay: "40ms" }}>
            NOWMALL <span className="mx-2 text-zinc-400">/</span> MUA SẮM, THEO CÁCH CỦA BẠN
          </p>
          <h1 className="nm-hero-ink mt-6 text-5xl font-semibold leading-[0.96] tracking-[-0.06em] sm:text-7xl lg:text-[6.25rem]" style={{ animationDelay: "130ms" }}>
            Tìm thấy
            <br />
            <span className="text-rose-700 dark:text-rose-300">điều mới.</span>
          </h1>
          <p className="nm-hero-ink mt-6 max-w-lg text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-400" style={{ animationDelay: "260ms" }}>
            Khám phá sản phẩm từ các shop, xem họ giới thiệu trực tiếp và chọn món phù hợp với bạn.
          </p>
          <div {...mag} className="nm-hero-ink mt-8 inline-block" style={{ animationDelay: "360ms" }}>
            <LinkButton href="/products" size="lg" className="rounded-full bg-zinc-950 px-7 text-white hover:bg-rose-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200">
              Khám phá NowMall <span className="ml-2" aria-hidden="true">↗</span>
            </LinkButton>
          </div>
          <p className="nm-hero-ink mt-5 text-xs tracking-wide text-zinc-500" style={{ animationDelay: "440ms" }}>Sản phẩm · Cửa hàng · Livestream</p>
        </div>

        <div
          className="nm-hero-media relative mx-auto w-full max-w-xl"
          role="region"
          aria-roledescription="carousel"
          aria-label="Sản phẩm ưu đãi nổi bật"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocusCapture={handleFocus}
          onBlurCapture={handleBlur}
        >
          {loading && slides.length === 0 ? (
            <div className="overflow-hidden rounded-[2rem] border border-[#E5E5EA] bg-white shadow-[0_18px_50px_rgba(0,0,0,0.08)]">
              <div className="aspect-[4/3] bg-[#F5F5F7]">
                <Skeleton className="h-full w-full rounded-none" />
              </div>
              <div className="space-y-3 bg-white p-5 sm:p-6">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-7 w-40" />
              </div>
            </div>
          ) : slides.length === 0 ? (
            <div className="overflow-hidden rounded-[2rem] border border-[#E5E5EA] bg-white shadow-[0_18px_50px_rgba(0,0,0,0.08)]">
              <div className="flex aspect-[4/3] items-center justify-center bg-[#F5F5F7] p-8">
                <span aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-full border border-[#D2D2D7] bg-white text-[#6E6E73]">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-8 w-8">
                    <path d="M6 8h12l-1 12H7L6 8Z" strokeLinejoin="round" />
                    <path d="M9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" />
                  </svg>
                </span>
              </div>
              <div className="bg-white p-5 sm:p-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6E6E73]">Khám phá NowMall</p>
                <p className="mt-2 text-xl font-semibold tracking-tight text-[#1D1D1F]">Ưu đãi đang chờ bạn.</p>
                <p className="mt-1 text-sm text-[#6E6E73]">Các sản phẩm đang giảm giá sẽ xuất hiện tại đây.</p>
                <Link href="/products?discountedOnly=true" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[#1D1D1F] underline-offset-4 hover:underline">
                  Xem ưu đãi <span aria-hidden="true">↗</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="relative">
              <div className="overflow-hidden rounded-[2rem] border border-[#E5E5EA] bg-white shadow-[0_18px_50px_rgba(0,0,0,0.08)]">
                <div className="relative aspect-[4/3] overflow-hidden bg-[#F5F5F7]">
                  {slides.map((product, slideIndex) => {
                    const image = product.images?.[0]?.imageUrl;
                    const isActive = slideIndex === active;
                    return (
                      <Link
                        key={product.id}
                        href={`/products/${product.id}`}
                        aria-label={`Xem ${product.name}`}
                        aria-hidden={!isActive}
                        tabIndex={isActive ? 0 : -1}
                        className={`absolute inset-0 flex items-center justify-center p-6 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none sm:p-10 ${
                          isActive ? "z-10 scale-100 opacity-100" : "pointer-events-none scale-[0.98] opacity-0"
                        }`}
                      >
                        {image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={image}
                            alt={product.name}
                            loading={slideIndex === 0 ? "eager" : "lazy"}
                            fetchPriority={slideIndex === 0 ? "high" : "auto"}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <span aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-full border border-[#D2D2D7] bg-white text-2xl font-semibold text-[#6E6E73]">
                            {product.name.trim().charAt(0).toUpperCase() || "N"}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                  {slides.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Sản phẩm trước"
                        onClick={() => goTo(active - 1)}
                        className="absolute left-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5E5EA] bg-white/90 text-lg text-[#1D1D1F] shadow-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D1D1F]"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label="Sản phẩm tiếp theo"
                        onClick={() => goTo(active + 1)}
                        className="absolute right-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-[#E5E5EA] bg-white/90 text-lg text-[#1D1D1F] shadow-sm transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D1D1F]"
                      >
                        →
                      </button>
                    </>
                  )}
                </div>

                <div className="bg-white p-5 sm:p-6">
                  <div className="grid">
                    {slides.map((product, slideIndex) => {
                      const isActive = slideIndex === active;
                      return (
                        <div
                          key={product.id}
                          aria-hidden={!isActive}
                          className={`col-start-1 row-start-1 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
                            isActive ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0"
                          }`}
                        >
                          <Link
                            href={`/products/${product.id}`}
                            tabIndex={isActive ? 0 : -1}
                            className="block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D1D1F]"
                          >
                            <HeroOfferCard product={product} />
                          </Link>
                        </div>
                      );
                    })}
                  </div>

                  {slides.length > 1 && (
                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#E5E5EA] pt-3">
                      <div className="flex items-center gap-1.5" role="tablist" aria-label="Chọn sản phẩm ưu đãi">
                        {slides.map((product, slideIndex) => (
                          <button
                            key={product.id}
                            type="button"
                            role="tab"
                            aria-selected={slideIndex === active}
                            aria-label={`Xem ${product.name} (${slideIndex + 1}/${slides.length})`}
                            onClick={() => goTo(slideIndex)}
                            className={`h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                              slideIndex === active ? "w-5 bg-[#1D1D1F]" : "w-1.5 bg-[#D2D2D7] hover:bg-[#8E8E93]"
                            }`}
                          />
                        ))}
                      </div>
                      <span aria-hidden="true" className="text-[11px] tabular-nums text-[#6E6E73]">
                        {active + 1} / {slides.length}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          <div aria-hidden="true" className="absolute -bottom-5 -left-4 -z-10 h-24 w-24 rounded-full border border-rose-800/20 sm:-left-8 sm:h-32 sm:w-32" />
        </div>
      </div>
    </section>
  );
}

function DiscountCountdown({ endsAt }: { endsAt: string }) {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  useEffect(() => {
    const endMs = Date.parse(endsAt);
    if (!Number.isFinite(endMs)) return undefined;
    const update = () => setRemainingMs(Math.max(0, endMs - Date.now()));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  if (remainingMs == null || remainingMs <= 0) return null;
  const days = Math.floor(remainingMs / 86_400_000);
  const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remainingMs % 3_600_000) / 60_000);
  return <p className="mt-2 text-[11px] tabular-nums text-zinc-500">{remainingMs === 0 ? "Ưu đãi vừa kết thúc" : `Còn ${days} ngày ${hours} giờ ${minutes} phút`}</p>;
}

function FeaturedDiscounts({ rows, loading }: { rows: Product[]; loading: boolean }) {
  if (!loading && rows.length === 0) return null;
  return (
    <section aria-label="Ưu đãi nổi bật" className="bg-[#f7f5f2] py-14 sm:py-16 dark:bg-zinc-900/50">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHead
          eyebrow="Ưu đãi có thật"
          title="Giá tốt, ngay lúc này."
          sub="Các sản phẩm đang có giảm giá trên NowMall."
          href="/products?discountedOnly=true"
          linkLabel="Xem tất cả ưu đãi"
        />
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="aspect-[4/5] rounded-2xl" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {rows.slice(0, 8).map((product, index) => {
              const endMs = product.discountEndsAt ? Date.parse(product.discountEndsAt) : Number.NaN;
              const hasEnd = Number.isFinite(endMs);
              return (
                <Reveal key={product.id} variant="up" delay={(index % 4) * 60}>
                  <Link href={`/products/${product.id}`} className="group block h-full overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-transform duration-300 hover:-translate-y-1 dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="relative aspect-[4/5] overflow-hidden bg-zinc-100 dark:bg-zinc-900">
                      {product.images?.[0]?.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={product.images[0].imageUrl} alt={product.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                      ) : <div className="flex h-full items-center justify-center text-xs text-zinc-400">Không có ảnh</div>}
                      <span className="absolute left-3 top-3 rounded-full bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white">-{product.discountPercent}%</span>
                    </div>
                    <div className="p-3 sm:p-4">
                      <p className="line-clamp-2 min-h-10 text-sm font-medium text-zinc-900 dark:text-zinc-100">{product.name}</p>
                      <ProductPrice product={product} size="sm" className="mt-2" />
                      {hasEnd && <DiscountCountdown endsAt={product.discountEndsAt!} />}
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/* ── Section 2 — Live now ─────────────────────────────────────────── */

function LiveVisual({ large = false, image }: { large?: boolean; image?: string | null }) {
  return (
    <div className={`relative overflow-hidden bg-zinc-950 ${large ? "h-56 sm:h-72" : "h-36"}`}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div aria-hidden="true" className="nm-kenburns absolute inset-0 bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950" />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/10" />
      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
        <span className="nm-live-dot h-1.5 w-1.5 rounded-full bg-white" /> LIVE
      </div>
      <div className="absolute inset-x-0 bottom-0 p-4 text-xs font-medium text-white/90">Đang phát trên NowMall</div>
    </div>
  );
}

function LiveNow({ rows }: { rows: Livestream[] }) {
  const [first, ...rest] = rows;
  const feature = useParallax(4, 1.03);
  const cover = (stream: Livestream) => stream.products?.find((entry) => entry.isPinned)?.product.images?.[0]?.imageUrl ?? stream.products?.[0]?.product.images?.[0]?.imageUrl ?? null;
  const pinned = (stream: Livestream) => stream.products?.find((entry) => entry.isPinned)?.product;
  return (
    <section aria-label="Livestream đang diễn ra" className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16">
      <SectionHead eyebrow="Live now" title="Đang diễn ra trên NowMall." sub="Vào phòng để xem, bình luận và khám phá sản phẩm đang giới thiệu." href="/livestreams" linkLabel="Tất cả phiên live" />
      {rows.length === 0 ? <EmptyState title="Hiện chưa có livestream nào đang phát" description="Các phiên live đang phát sẽ xuất hiện tại đây." icon="📡" action={<LinkButton href="/products" variant="outline" size="sm">Khám phá sản phẩm</LinkButton>} /> :
        <div className="grid gap-4 lg:grid-cols-3">
          <Link href={`/livestreams/${first!.id}`} {...feature} className="group overflow-hidden rounded-[1.5rem] border border-zinc-200 bg-white lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-950">
            <div data-parallax className="transition-transform duration-500 group-hover:scale-[1.02]"><LiveVisual large image={cover(first!)} /></div>
            <div className="p-5"><p className="text-xs text-zinc-500">{first!.type === "SUPER" ? "Super Live" : first!.shop?.name ?? "NowMall"}</p><h3 className="mt-2 text-xl font-semibold tracking-tight">{first!.title}</h3>
              {pinned(first!) && <div className="mt-3 flex items-center gap-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900"><span className="min-w-0 flex-1 truncate text-sm">Đang giới thiệu: {pinned(first!)!.name}</span><ProductPrice product={pinned(first!)!} size="sm" /></div>}
              <span className="mt-4 inline-flex rounded-full bg-zinc-950 px-4 py-2 text-xs font-semibold text-white dark:bg-white dark:text-zinc-950">Vào xem phiên live ↗</span>
            </div>
          </Link>
          <div className="flex gap-4 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
            {rest.slice(0, 4).map((stream) => <Link key={stream.id} href={`/livestreams/${stream.id}`} className="group w-[80vw] shrink-0 overflow-hidden rounded-[1.5rem] border border-zinc-200 bg-white sm:w-72 lg:w-auto dark:border-zinc-800 dark:bg-zinc-950">
              <LiveVisual image={cover(stream)} /><div className="p-4"><p className="text-xs text-zinc-500">{stream.type === "SUPER" ? "Super Live" : stream.shop?.name ?? "NowMall"}</p><p className="mt-1 line-clamp-2 font-medium">{stream.title}</p>
              {pinned(stream) && <div className="mt-3 flex items-center justify-between gap-2"><span className="truncate text-xs text-zinc-500">{pinned(stream)!.name}</span><ProductPrice product={pinned(stream)!} size="sm" /></div>}
            </div></Link>)}
          </div>
        </div>}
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
    <section aria-label="Sản phẩm khám phá" className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16">
      <SectionHead eyebrow="Fresh finds" title="Món hay, vừa được đăng." sub="Khám phá sản phẩm mới từ các cửa hàng trên NowMall." href="/products" linkLabel="Khám phá sản phẩm" />
      {rows.length === 0 ? <EmptyState title="Chưa có sản phẩm" description="Sản phẩm mới sẽ xuất hiện tại đây khi được đăng bán." icon="🛍️" /> : <div className="space-y-6">
        {a && <FeatureProduct p={a} reverse={false} />}{b && <FeatureProduct p={b} reverse />}
        {rest.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">{rest.map((p) => <ProductCard key={p.id} href={`/products/${p.id}`} image={p.images?.[0]?.imageUrl ?? null} name={p.name} price={p.finalPrice} originalPrice={p.price} discountPercent={p.discountPercent} subtitle={p.shop?.name} />)}</div>}
      </div>}
    </section>
  );
}

function QuickAddProduct({ product }: { product: Product }) {
  const { user } = useAuth();
  const router = useRouter();
  const { push } = useToast();
  const [busy, setBusy] = useState(false);
  const stock = product.inventory ? Math.max(0, product.inventory.quantity - product.inventory.reservedQuantity) : 0;
  const add = async () => {
    if (!user) { router.push(`/login?next=${encodeURIComponent(`/products/${product.id}`)}`); return; }
    if (user.role !== "USER" || stock <= 0 || busy) return;
    setBusy(true);
    try { await cartApi.add({ productId: product.id, quantity: 1 }); push("success", "Đã thêm vào giỏ hàng."); }
    catch (error: unknown) { push("error", errMsg(error, "Thêm vào giỏ thất bại")); }
    finally { setBusy(false); }
  };
  return <Button type="button" size="sm" disabled={stock <= 0 || busy || (user != null && user.role !== "USER")} loading={busy} onClick={() => void add()} className="w-full">{stock <= 0 ? "Tạm hết hàng" : "Thêm nhanh vào giỏ"}</Button>;
}

/* ── Section 4 — Categories ───────────────────────────────────────── */

function Categories({ rows }: { rows: Category[] }) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const [productImages, setProductImages] = useState<Record<string, string>>({});

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return undefined;
    const update = () => {
      setCanLeft(rail.scrollLeft > 4);
      setCanRight(rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 4);
    };
    update();
    rail.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(rail);
    return () => {
      rail.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [rows.length]);

  useEffect(() => {
    if (rows.length === 0) return undefined;
    let cancelled = false;
    catalogApi.products({ sort: "newest", limit: 100 })
      .then((result) => {
        if (cancelled) return;
        const next: Record<string, string> = {};
        for (const product of result.data ?? []) {
          const image = product.images?.[0]?.imageUrl;
          if (image != null && image !== "" && next[product.categoryId] == null) {
            next[product.categoryId] = image;
          }
        }
        setProductImages(next);
      })
      .catch(() => {
        // Fall back to category.imageUrl or the initial-letter tile when products are unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [rows]);

  return (
    <section aria-label="Danh mục" className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-16">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#6E6E73] dark:text-zinc-400">Khám phá theo chủ đề</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#1D1D1F] dark:text-zinc-50">Mua theo danh mục</h2>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Cuộn danh mục sang trái"
            disabled={!canLeft}
            onClick={() => railRef.current?.scrollBy({ left: -360, behavior: "smooth" })}
            className="h-10 w-10 rounded-full border border-[#E5E5EA] bg-white text-lg text-[#1D1D1F] transition hover:bg-[#F5F5F7] disabled:opacity-30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:bg-zinc-900"
          >
            ←
          </button>
          <button
            type="button"
            aria-label="Cuộn danh mục sang phải"
            disabled={!canRight}
            onClick={() => railRef.current?.scrollBy({ left: 360, behavior: "smooth" })}
            className="h-10 w-10 rounded-full border border-[#E5E5EA] bg-white text-lg text-[#1D1D1F] transition hover:bg-[#F5F5F7] disabled:opacity-30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:bg-zinc-900"
          >
            →
          </button>
        </div>
      </div>
      {!rows.length ? (
        <div className="mt-6"><EmptyState title="Chưa có danh mục" description="Danh mục sẽ xuất hiện tại đây khi được công bố." icon="🗂️" /></div>
      ) : (
        <div ref={railRef} className="nm-home-rail mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3" aria-label="Danh sách danh mục">
          {rows.map((category) => {
            const image = category.imageUrl ?? productImages[category.id] ?? null;
            const initial = category.name.trim().charAt(0).toUpperCase() || "?";
            return (
              <Link
                key={category.id}
                href={`/products?categoryId=${category.id}`}
                className="group flex w-[72vw] max-w-[300px] shrink-0 snap-start flex-col overflow-hidden rounded-[22px] border border-[#E5E5EA] bg-white text-[#1D1D1F] transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(0,0,0,0.06)] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:hover:shadow-[0_10px_30px_rgba(0,0,0,0.35)] sm:w-[260px]"
              >
                <div className="relative flex h-36 items-center justify-center overflow-hidden bg-[#F5F5F7] dark:bg-zinc-900">
                  <span
                    aria-hidden="true"
                    className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#E5E5EA] bg-white text-2xl font-semibold text-[#6E6E73] transition-transform duration-300 ease-out group-hover:scale-[1.04] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400"
                  >
                    {initial}
                  </span>
                  {image != null && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      onError={(event) => { event.currentTarget.style.display = "none"; }}
                      className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <span className="line-clamp-2 text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-zinc-50">{category.name}</span>
                  {category.description && (
                    <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-[#6E6E73] dark:text-zinc-400">{category.description}</span>
                  )}
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#6E6E73] dark:text-zinc-400">
                    Xem danh mục <span aria-hidden="true" className="transition-transform duration-300 group-hover:translate-x-0.5">→</span>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function HorizontalShowcase({ rows }: { rows: Product[] }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const section = sectionRef.current;
    const rail = railRef.current;
    if (!section || !rail) return undefined;
    const media = window.matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!media.matches) { setProgress(0); return; }
        const travel = Math.max(0, rail.scrollWidth - window.innerWidth + 64);
        const bounds = section.getBoundingClientRect();
        const scrollRange = Math.max(1, section.offsetHeight - window.innerHeight);
        const value = Math.min(1, Math.max(0, -bounds.top / scrollRange));
        rail.style.transform = `translate3d(${-travel * value}px,0,0)`;
        setProgress(value);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    media.addEventListener("change", update);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(rail);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      media.removeEventListener("change", update);
      observer?.disconnect();
    };
  }, [rows.length]);
  if (rows.length < 2) return null;
  return (
    <section ref={sectionRef} aria-label="Sản phẩm được khám phá" className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:h-[180vh] lg:py-0">
      <div className="lg:sticky lg:top-20 lg:flex lg:h-[calc(100vh-5rem)] lg:flex-col lg:justify-center lg:overflow-hidden">
        <SectionHead eyebrow="A closer look" title="Những lựa chọn đáng khám phá." sub="Sản phẩm mới được đăng bán trên NowMall." href="/products" linkLabel="Xem toàn bộ" />
        <div ref={railRef} className="nm-home-horizontal flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 lg:w-max lg:snap-none lg:overflow-visible lg:pb-0" style={{ willChange: "transform" }}>
          {rows.map((product) => <div key={product.id} className="w-[76vw] max-w-[320px] shrink-0 snap-start lg:w-[330px]">
            <ProductCard href={`/products/${product.id}`} image={product.images?.[0]?.imageUrl ?? null} name={product.name} price={product.finalPrice} originalPrice={product.price} discountPercent={product.discountPercent} subtitle={product.shop?.name} stockLabel={product.inventory ? `Còn ${Math.max(0, product.inventory.quantity - product.inventory.reservedQuantity)}` : undefined} />
          </div>)}
        </div>
        <div className="mt-5 hidden items-center gap-4 lg:flex" aria-label="Tiến trình cuộn ngang">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"><div className="h-full origin-left rounded-full bg-rose-700 transition-transform duration-100 dark:bg-rose-400" style={{ transform: `scaleX(${progress})` }} /></div>
          <span className="text-xs tabular-nums text-zinc-500">{Math.round(progress * 100)}%</span>
        </div>
      </div>
    </section>
  );
}

function FeaturedShops({ rows, loading }: { rows: Shop[]; loading: boolean }) {
  if (!loading && rows.length === 0) return null;
  return <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8"><SectionHead eyebrow="Các cửa hàng" title="Khám phá shop." href="/shops" linkLabel="Tất cả cửa hàng" />{loading ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-2xl" />)}</div> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{rows.slice(0, 4).map((shop) => <Link key={shop.id} href={`/shops/${shop.id}`} className="group rounded-2xl border border-zinc-200 bg-white p-4 transition-transform hover:-translate-y-0.5 dark:border-zinc-800 dark:bg-zinc-950"><div className="flex items-center gap-3">{shop.logo ? <img src={shop.logo} alt="" loading="lazy" className="h-12 w-12 rounded-full object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-lg font-semibold dark:bg-zinc-800">{shop.name.slice(0,1)}</span>}<span className="min-w-0"><span className="block truncate font-medium">{shop.name}</span><span className="text-xs text-zinc-500">/{shop.slug}</span></span></div>{shop.description && <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-zinc-500">{shop.description}</p>}</Link>)}</div>}</section>;
}

/* ── Section 5 — NowMall moments (editorial) ──────────────────────── */

function ProductDiscoveryGrid({ rows }: { rows: Product[] }) {
  return <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8"><SectionHead eyebrow="Chọn món bạn thích" title="Khám phá sản phẩm." href="/products" linkLabel="Xem tất cả" />{rows.length === 0 ? <EmptyState title="Chưa có sản phẩm" description="Sản phẩm sẽ xuất hiện tại đây khi được đăng bán." /> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">{rows.slice(0, 8).map((product) => <article key={product.id} className="flex min-w-0 flex-col"><ProductCard href={`/products/${product.id}`} image={product.images?.[0]?.imageUrl ?? null} name={product.name} price={product.finalPrice} originalPrice={product.price} discountPercent={product.discountPercent} subtitle={product.shop?.name} stockLabel={product.inventory ? `Còn ${Math.max(0, product.inventory.quantity - product.inventory.reservedQuantity)}` : undefined} /><div className="-mt-1 px-2 pb-2"><QuickAddProduct product={product} /></div></article>)}</div>}</section>;
}

function BrandStory() {
  return <section className="mx-auto max-w-7xl px-5 pb-16 pt-6 sm:px-8"><div className="grid gap-6 rounded-[2rem] bg-zinc-950 p-7 text-white sm:p-10 lg:grid-cols-[1fr_auto] lg:items-end"><div><p className="text-xs font-semibold uppercase tracking-[0.25em] text-rose-300">NowMall, gần hơn với điều bạn cần</p><h2 className="mt-4 max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">Khám phá. Kết nối. Mua sắm.</h2><p className="mt-3 max-w-xl text-sm leading-relaxed text-white/65">Tìm sản phẩm từ các cửa hàng, tham gia livestream và theo dõi đơn hàng ngay trên NowMall.</p></div><LinkButton href="/livestreams" variant="outline" className="border-white/30 text-white hover:bg-white/10">Khám phá livestream ↗</LinkButton></div></section>;
}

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
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopsLoading, setShopsLoading] = useState(true);
  const [discounted, setDiscounted] = useState<Product[]>([]);
  const [discountsLoading, setDiscountsLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cats, live, products, shopsResult] = await Promise.allSettled([
        catalogApi.categories(),
        livestreamsApi.list({ status: "LIVE" }),
        catalogApi.products({ sort: "newest", limit: 8 }),
        catalogApi.shops(),
      ]);
      catalogApi.products({ discountedOnly: true, sort: "price_desc", limit: 20 })
        .then((result) => {
          if (!cancelled) {
            setDiscounted(result.data ?? []);
          }
        })
        .catch(() => {
          // Keep the rest of the homepage usable if the optional offer feed fails.
        })
        .finally(() => {
          if (!cancelled) setDiscountsLoading(false);
        });
      if (cancelled) return;
      const failures: string[] = [];
      if (cats.status === "fulfilled") setCategories(cats.value);
      else failures.push("danh mục");
      if (live.status === "fulfilled") setLiveStreams(live.value);
      else failures.push("livestream");
      if (products.status === "fulfilled") setFeatured(products.value.data ?? []);
      else failures.push("sản phẩm");
      if (shopsResult.status === "fulfilled") {
        setShops(shopsResult.value.filter((shop) => shop.status === "ACTIVE"));
        setShopsLoading(false);
      } else {
        setShops([]);
        setShopsLoading(false);
      }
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
      <Hero rows={discounted} loading={discountsLoading} />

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
          <FeaturedDiscounts rows={discounted} loading={discountsLoading} />
          {error != null && (
            <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
              <Alert tone="error">{error}</Alert>
            </div>
          )}
          <LiveNow rows={liveStreams} />
          <FeaturedShops rows={shops} loading={shopsLoading} />
          <HorizontalShowcase rows={featured} />
          <Discover rows={featured} />
          <Categories rows={categories} />
          <ProductDiscoveryGrid rows={featured} />
          <BrandStory />
        </>
      )}
    </>
  );
}
