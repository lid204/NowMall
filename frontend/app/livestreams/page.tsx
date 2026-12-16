"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { livestreamsApi, type Livestream } from "../../lib/api";
import { errMsg } from "../../lib/format";
import { EmptyState, ErrorState, LinkButton, LoadingState, PageHeader, Skeleton } from "../../components/ui";
import { Reveal } from "../../components/motion";
import { ProductPrice } from "../../components/product-pricing";

export default function LivestreamsPage() {
  const [rows, setRows] = useState<Livestream[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    livestreamsApi
      .list({ status: "LIVE" })
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi tải livestream"));
          setRows([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (rows == null && error == null) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải livestream..." />
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      </div>
    );
  }

  if (error != null) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      </div>
    );
  }

  const liveRows = rows ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader title="Livestream đang phát" description="Ghép phòng xem, bình luận và chốt sản phẩm ghim cùng shop." />

      {liveRows.length === 0 ? (
        <EmptyState
          title="Hiện chưa có livestream nào đang phát"
          description="Khi shop hoặc admin mở phiên live, bạn sẽ thấy chúng tại đây. Thử quay lại trang sản phẩm trong lúc chờ."
          icon="📡"
          action={<LinkButton href="/products" variant="outline" size="sm">Xem sản phẩm</LinkButton>}
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {liveRows.map((s, i) => {
            const pinnedProduct = s.products?.find((entry) => entry.isPinned === true)?.product;
            return (
            <Reveal key={s.id} variant="scale" delay={(i % 3) * 70}>
              <Link
                href={`/livestreams/${s.id}`}
                className="group relative flex h-full flex-col overflow-hidden rounded-[1.75rem] border border-zinc-200/80 bg-white shadow-[0_12px_40px_-28px_rgba(24,24,27,0.35)] transition-all duration-300 hover:-translate-y-1 hover:border-zinc-300 hover:shadow-[0_24px_60px_-32px_rgba(24,24,27,0.45)] dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="relative h-52 overflow-hidden bg-[radial-gradient(ellipse_at_70%_0%,rgba(244,63,94,0.22),transparent_48%),linear-gradient(135deg,#18181b,#27272a_55%,#09090b)] sm:h-56">
                  <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
                    <div className="absolute h-36 w-36 rounded-full border border-white/[0.08]" />
                    <div className="absolute h-56 w-56 rounded-full border border-white/[0.05]" />
                    <div className="absolute h-72 w-72 rounded-full border border-white/[0.035]" />
                    <span className="text-6xl font-semibold tracking-tighter text-white/[0.08]">LIVE</span>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent" />
                  <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-rose-600 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-white shadow-lg shadow-rose-950/30">
                    <span className="nm-live-dot h-1.5 w-1.5 rounded-full bg-white" /> Live
                  </div>
                  <span className="absolute bottom-4 right-4 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[11px] font-medium text-white/85 backdrop-blur">Đang phát</span>
                </div>
                <div className="flex flex-1 flex-col p-5 sm:p-6">
                  <div className="flex items-center gap-2 text-xs">
                    {s.type === "SUPER" ? (
                      <span className="rounded-full bg-zinc-100 px-2.5 py-1 font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">Super Live</span>
                    ) : (
                      <span className="font-medium text-zinc-500">{s.shop?.name ?? "Shop"}</span>
                    )}
                    <span className="ml-auto text-zinc-400">{s.status}</span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-lg font-semibold leading-snug tracking-tight text-zinc-900 transition-colors group-hover:text-rose-600 dark:text-zinc-100 dark:group-hover:text-rose-400">
                    {s.title}
                  </p>
                  {s.type !== "SUPER" && s.shop != null && (
                    <p className="mt-1.5 text-sm text-zinc-500">{s.shop.name}</p>
                  )}
                  {pinnedProduct && (
                    <div className="mt-5 flex items-center justify-between gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-zinc-400">Sản phẩm đang ghim</p>
                        <p className="mt-1 truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">{pinnedProduct.name}</p>
                      </div>
                      <ProductPrice product={pinnedProduct} size="sm" className="shrink-0" />
                    </div>
                  )}
                </div>
              </Link>
            </Reveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
