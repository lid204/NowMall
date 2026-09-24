"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { reviewsApi, type Review } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

export default function MyReviewsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 20;

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    setLoading(true);
    void reviewsApi
      .my({ page, limit })
      .then((r) => {
        setReviews(r.data);
        setTotal(r.meta.total ?? 0);
        setLoading(false);
      })
      .catch((err: unknown) => {
        const msg =
          err != null && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "Lỗi tải đánh giá";
        setError(msg);
        setLoading(false);
      });
  }, [authLoading, user, router, page]);

  if (authLoading || loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (user == null) return null;
  if (error != null) {
    return <div className="mx-auto max-w-3xl p-6 text-sm text-rose-600">{error}</div>;
  }

  const totalPages = Math.ceil(total / limit) || 1;

  return (
    <div className="mx-auto max-w-3xl p-6">
      <Link href="/orders" className="text-sm text-zinc-500 underline">
        ← Quay lại đơn hàng
      </Link>
      <h1 className="mt-2 text-xl font-semibold">Đánh giá của tôi</h1>
      {reviews.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">Bạn chưa có đánh giá nào.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reviews.map((r) => (
            <li
              key={r.id}
              className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium">{r.product?.name ?? r.productId}</span>
                <span className="text-amber-500">{"★".repeat(r.rating)}</span>
                <span className="text-zinc-400">{"☆".repeat(5 - r.rating)}</span>
              </div>
              {r.product && (
                <Link
                  href={`/products/${r.productId}`}
                  className="text-xs text-zinc-500 underline"
                >
                  Xem sản phẩm
                </Link>
              )}
              {r.order && (
                <p className="text-xs text-zinc-500">
                  Đơn hàng: {r.order.orderCode}
                </p>
              )}
              {r.content && <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">{r.content}</p>}
              <p className="mt-1 text-xs text-zinc-400">{new Date(r.createdAt).toLocaleString("vi-VN")}</p>
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-2 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-3 py-1 disabled:opacity-40">
            Trước
          </button>
          <span>
            {page} / {totalPages}
          </span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded border px-3 py-1 disabled:opacity-40">
            Sau
          </button>
        </div>
      )}
    </div>
  );
}
