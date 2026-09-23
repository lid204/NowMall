"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, type Category, type Product } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

type Filters = {
  search: string;
  categoryId: string;
  minPrice: string;
  maxPrice: string;
  sort: "price_asc" | "price_desc" | "newest" | "name";
  page: number;
};

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

export default function ProductsPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [data, setData] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({
    search: "",
    categoryId: "",
    minPrice: "",
    maxPrice: "",
    sort: "newest",
    page: 1,
  });
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    void catalogApi
      .categories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const load = async () => {
      try {
        const res = await catalogApi.products({
          search: filters.search || undefined,
          categoryId: filters.categoryId || undefined,
          minPrice: filters.minPrice ? Number(filters.minPrice) : undefined,
          maxPrice: filters.maxPrice ? Number(filters.maxPrice) : undefined,
          sort: filters.sort,
          page: filters.page,
          limit: 20,
        });
        if (cancelled) return;
        setData(res.data);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
      } catch (err) {
        if (cancelled) return;
        setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi tải sản phẩm");
        setData([]);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [filters]);

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Danh sách sản phẩm</h1>
        {!authLoading && (user?.role === "SELLER" || user?.role === "ADMIN") && (
          <span className="text-xs text-zinc-500">Xem trang quản lý ở menu trên.</span>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <input
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
          placeholder="Tìm kiếm..."
          className="w-56 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
        <select
          value={filters.categoryId}
          onChange={(e) => setFilters((f) => ({ ...f, categoryId: e.target.value, page: 1 }))}
          className="rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={filters.minPrice}
          onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value, page: 1 }))}
          placeholder="Giá từ"
          className="w-28 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
        <input
          type="number"
          value={filters.maxPrice}
          onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value, page: 1 }))}
          placeholder="Đến"
          className="w-28 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
        <select
          value={filters.sort}
          onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value as Filters["sort"], page: 1 }))}
          className="rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        >
          <option value="newest">Mới nhất</option>
          <option value="price_asc">Giá thấp → cao</option>
          <option value="price_desc">Giá cao → thấp</option>
          <option value="name">Tên A→Z</option>
        </select>
      </div>

      {error != null && <p className="mt-4 text-sm text-rose-600">{error}</p>}

      {data == null && error == null && <p className="mt-6 text-sm text-zinc-500">Đang tải...</p>}

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {data?.map((p) => (
          <Link
            key={p.id}
            href={`/products/${p.id}`}
            className="group rounded-xl border border-zinc-200 bg-white p-3 transition hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950"
          >
            {p.images != null && p.images.length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.images[0]!.imageUrl} alt={p.name} className="h-36 w-full rounded-lg object-cover" />
            ) : (
              <div className="flex h-36 w-full items-center justify-center rounded-lg bg-zinc-100 text-xs text-zinc-400 dark:bg-zinc-900">
                Không có ảnh
              </div>
            )}
            <p className="mt-2 line-clamp-2 text-sm font-medium">{p.name}</p>
            <p className="mt-1 text-sm font-semibold text-rose-600">{fmtPrice(p.price)}</p>
            <p className="text-xs text-zinc-500">
              {p.inventory != null ? `Còn ${p.inventory.quantity - p.inventory.reservedQuantity}` : "Liên hệ"}
            </p>
          </Link>
        ))}
      </div>

      {data != null && data.length === 0 && error == null && (
        <p className="mt-6 text-center text-sm text-zinc-500">Không tìm thấy sản phẩm.</p>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3 text-sm">
          <button
            type="button"
            disabled={filters.page <= 1}
            onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
            className="rounded border px-3 py-1 disabled:opacity-40"
          >
            Trước
          </button>
          <span className="text-zinc-500">
            {filters.page} / {totalPages} · {total} SP
          </span>
          <button
            type="button"
            disabled={filters.page >= totalPages}
            onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
            className="rounded border px-3 py-1 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      )}
    </div>
  );
}
