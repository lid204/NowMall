"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, type Shop } from "../../lib/api";
import { errMsg } from "../../lib/format";
import { EmptyState, ErrorState, LoadingState, PageHeader, Skeleton } from "../../components/ui";

export default function ShopsPage() {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void catalogApi
      .shops()
      .then((list) => {
        if (!cancelled) setShops(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi tải danh sách shop"));
          setShops([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:py-10">
      <div className="relative overflow-hidden rounded-[2rem] border border-zinc-200/80 bg-gradient-to-br from-white via-amber-50/60 to-rose-50/60 p-6 shadow-sm sm:p-10 dark:border-zinc-800 dark:from-zinc-950 dark:via-zinc-900 dark:to-rose-950/30">
        <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-amber-200/30 blur-3xl dark:bg-rose-900/20" />
        <div className="relative max-w-2xl">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-rose-600 dark:text-rose-400">GIAN HÀNG ĐƯỢC TUYỂN CHỌN</p>
          <PageHeader title="Cửa hàng trên NowMall" description="Khám phá shop và sản phẩm của từng shop." />
        </div>
      </div>

      {shops == null && error == null && (
        <>
          <LoadingState label="Đang tải danh sách shop..." />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        </>
      )}

      {error != null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      {shops != null && shops.length === 0 && error == null && (
        <EmptyState title="Chưa có shop nào" description="Admin đang duyệt các shop mới. Quay lại sau nhé!" icon="🏪" />
      )}

      {shops != null && shops.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shops.map((s) => (
            <Link
              key={s.id}
              href={`/shops/${s.id}`}
              className="rounded-xl border border-zinc-200 bg-white p-4 transition hover:border-zinc-400 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600"
            >
              <div className="flex items-center gap-3">
                {s.logo != null && s.logo !== "" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.logo} alt={s.name} className="h-11 w-11 shrink-0 rounded-full object-cover" />
                ) : (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                    {s.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">{s.name}</p>
                  <p className="truncate text-xs text-zinc-500">/{s.slug}</p>
                </div>
              </div>
              {s.description != null && (
                <p className="mt-2 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{s.description}</p>
              )}
              <p className="mt-2 text-xs font-medium text-emerald-600">
                {s.status === "ACTIVE" ? "● Đang hoạt động" : s.status === "PENDING" ? "◷ Chờ duyệt" : "■ Tạm khóa"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
