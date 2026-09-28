"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { livestreamsApi, type Livestream } from "../../lib/api";
import { errMsg } from "../../lib/format";
import { Badge, Card, EmptyState, ErrorState, LinkButton, LoadingState, PageHeader, Skeleton } from "../../components/ui";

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
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {liveRows.map((s) => (
            <Link key={s.id} href={`/livestreams/${s.id}`}>
              <Card className="group p-4 transition hover:border-zinc-400 hover:shadow-sm dark:hover:border-zinc-700">
                <div className="flex items-center gap-2">
                  <Badge tone="error">● LIVE</Badge>
                  {s.type === "SUPER" ? (
                    <Badge tone="info">Super Live</Badge>
                  ) : (
                    <span className="text-xs text-zinc-500">{s.shop?.name ?? "Shop"}</span>
                  )}
                  <span className="ml-auto text-xs text-zinc-400">{s.status}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-medium text-zinc-900 group-hover:underline dark:text-zinc-100">
                  {s.title}
                </p>
                {s.type !== "SUPER" && s.shop != null && (
                  <p className="mt-1 text-xs text-zinc-500">Shop: {s.shop.name}</p>
                )}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
