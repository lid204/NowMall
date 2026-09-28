"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { reviewsApi, type Review } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { errMsg, fmtDateTime } from "../../../lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  LinkButton,
  LoadingState,
  PageHeader,
  Pagination,
  Skeleton,
  Stars,
} from "../../../components/ui";

export default function MyReviewsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 20;

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    void reviewsApi
      .my({ page, limit })
      .then((r) => {
        if (cancelled) return;
        setReviews(r.data);
        setTotal(r.meta.total ?? 0);
        setTotalPages(r.meta.totalPages ?? 1);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Lỗi tải đánh giá"));
        setReviews([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router, page]);

  if (authLoading || reviews == null) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải đánh giá..." />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (user == null) return null;
  if (error != null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        back={{ href: "/orders", label: "Đơn hàng" }}
        title="Đánh giá của tôi"
        description="Tất cả nhận xét bạn đã gửi cho sản phẩm đã mua."
      />

      {reviews.length === 0 ? (
        <EmptyState
          title="Bạn chưa có đánh giá nào"
          description="Mua hàng, nhận hàng và đánh giá để giúp cộng đồng người mua khác."
          icon="⭐"
          action={<LinkButton href="/orders">Xem đơn hàng của tôi</LinkButton>}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {reviews.map((r) => (
              <li key={r.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {r.product?.name ?? r.productId}
                    </span>
                    <Stars value={r.rating} />
                    <span className="text-xs text-zinc-500">{fmtDateTime(r.createdAt)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs">
                    {r.product != null && (
                      <Link href={`/products/${r.productId}`} className="text-zinc-500 underline hover:text-zinc-900">
                        Xem sản phẩm
                      </Link>
                    )}
                    {r.order != null && (
                      <span className="text-zinc-500">Đơn hàng: {r.order.orderCode}</span>
                    )}
                  </div>
                  {r.content != null && r.content !== "" && (
                    <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">{r.content}</p>
                  )}
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="đánh giá" />
        </>
      )}
    </div>
  );
}
