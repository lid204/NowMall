"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { livestreamsApi, type Livestream } from "../../lib/api";
import { errMsg } from "../../lib/format";
import { EmptyState, ErrorState, LinkButton, LoadingState, PageHeader, Skeleton } from "../../components/ui";
import { Reveal } from "../../components/motion";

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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader title="Livestream đang phát" description="Ghép phòng xem, bình luận và chốt sản phẩm ghim cùng shop." />

      {liveRows.length === 0 ? (
        <EmptyState
          title="Hiện chưa có livestream nào đang phát"
          description="Khi shop hoặc admin mở phiên live, bạn sẽ thấy chúng tại đây. Thử quay lại trang sản phẩm trong lúc chờ."
          icon="📡"
          action={<LinkButton href="/products" variant="outline" size="sm">Xem sản phẩm</LinkButton>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {liveRows.map((s, i) => (
            <Reveal key={s.id} variant="scale" delay={(i % 3) * 70}>
              <Link
                href={`/livestreams/${s.id}`}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-zinc-400 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600"
              >
                <div className="relative h-28 overflow-hidden bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950">
                  <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
                    <div className="absolute h-20 w-20 rounded-full border border-white/10" />
                    <div className="absolute h-32 w-32 rounded-full border border-white/5" />
                  </div>
                  <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                    <span className="nm-live-dot h-1.5 w-1.5 rounded-full bg-white" />
                    Live
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center gap-2 text-xs">
                    {s.type === "SUPER" ? (
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                        Super Live
                      </span>
                    ) : (
                      <span className="font-medium text-zinc-500">{s.shop?.name ?? "Shop"}</span>
                    )}
                    <span className="ml-auto text-zinc-400">{s.status}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-medium text-zinc-900 group-hover:underline dark:text-zinc-100">
                    {s.title}
                  </p>
                  {s.type !== "SUPER" && s.shop != null && (
                    <p className="mt-1 text-xs text-zinc-500">Shop: {s.shop.name}</p>
                  )}
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
