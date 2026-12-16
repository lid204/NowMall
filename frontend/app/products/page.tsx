"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { catalogApi, toQuery, type Category, type Product } from "../../lib/api";
import { errMsg } from "../../lib/format";
import { Badge, Card, EmptyState, ErrorState, Input, LoadingState, LinkButton, PageHeader, Pagination, ProductCard, Select, Skeleton } from "../../components/ui";
import { Reveal } from "../../components/motion";

type Filters = {
  search: string;
  categoryId: string;
  minPrice: string;
  maxPrice: string;
  sort: "price_asc" | "price_desc" | "newest" | "name";
  discountedOnly: boolean;
  page: number;
};

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-8 text-sm text-zinc-500">Đang tải sản phẩm...</div>}>
      <ProductsInner />
    </Suspense>
  );
}

function ProductsInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [data, setData] = useState<Product[] | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [featured, setFeatured] = useState<Product[] | null>(null);
  const [filters, setFilters] = useState<Filters>({
    search: "",
    categoryId: "",
    minPrice: "",
    maxPrice: "",
    sort: "newest",
    discountedOnly: false,
    page: 1,
  });

  // Seed from ?search= and ?categoryId= (navbar and homepage category chips).
  useEffect(() => {
    const s = searchParams.get("search") ?? "";
    const c = searchParams.get("categoryId") ?? "";
    const discountedOnly = searchParams.get("discountedOnly") === "true";
    setFilters((f) => ({ ...f, search: s, categoryId: c, discountedOnly, page: 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  const syncQuery = (next: Filters) => {
    const q = toQuery({
      search: next.search || undefined,
      categoryId: next.categoryId || undefined,
      sort: next.sort !== "newest" ? next.sort : undefined,
      discountedOnly: next.discountedOnly || undefined,
    });
    // Don't pollute history for every keystroke — just replace.
    if (next.search || next.categoryId || next.sort !== "newest" || next.discountedOnly) {
      router.replace(`/products${q}`);
    } else if (window.location.search.length > 1) {
      router.replace("/products");
    }
  };

  useEffect(() => {
    void catalogApi
      .categories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  // "Featured" strip from real newest-stock data. No trending API exists →
  // that section is intentionally omitted (never faked).
  useEffect(() => {
    let cancelled = false;
    catalogApi
      .products({ sort: "newest", limit: 4 })
      .then((r) => {
        if (!cancelled) setFeatured(r.data);
      })
      .catch(() => {
        if (!cancelled) setFeatured([]);
      });
    return () => {
      cancelled = true;
    };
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
          discountedOnly: filters.discountedOnly || undefined,
          page: filters.page,
          limit: 20,
        });
        if (cancelled) return;
        setData(res.data);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
      } catch (err: unknown) {
        if (cancelled) return;
        setError(errMsg(err, "Lỗi tải sản phẩm"));
        setData([]);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [filters]);

  const stockLabelFor = (p: Product): string => {
    if (p.inventory == null) return "Liên hệ tồn kho";
    const avail = p.inventory.quantity - p.inventory.reservedQuantity;
    if (avail <= 0) return "Tạm hết hàng";
    return `Còn ${avail}`;
  };

  const showHero = featured != null && featured.length > 0 && filters.search === "" && filters.categoryId === "" && filters.minPrice === "" && filters.maxPrice === "" && filters.sort === "newest" && filters.page === 1;
  const activeSearch = filters.search !== "";

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:py-10">
      <div className="relative overflow-hidden rounded-[2rem] border border-zinc-200/80 bg-gradient-to-br from-white via-rose-50/50 to-amber-50/70 p-6 shadow-sm sm:p-10 dark:border-zinc-800 dark:from-zinc-950 dark:via-zinc-900 dark:to-rose-950/30">
        <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full bg-rose-200/30 blur-3xl dark:bg-rose-900/20" />
        <div className="relative max-w-2xl">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-rose-600 dark:text-rose-400">NOWMALL · CỬA HÀNG TRỰC TUYẾN</p>
          <PageHeader title="Khám phá sản phẩm" description="Lọc theo danh mục, mức giá và sắp xếp theo nhu cầu của bạn." />
        </div>
      </div>

      {/* Featured (real newest stock, unfiltered first page only) */}
      {showHero && (
        <Reveal variant="up" label="Sản phẩm nổi bật">
          <section aria-label="Sản phẩm nổi bật" className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-6 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-600">Nổi bật</p>
                <h2 className="mt-1 text-lg font-bold tracking-tight text-zinc-950 sm:text-xl dark:text-zinc-50">
                  Mới lên keref
                </h2>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {featured!.map((p, i) => (
                <Reveal key={p.id} variant="scale" delay={(i % 4) * 70}>
                  <ProductCard
                    href={`/products/${p.id}`}
                    image={p.images?.[0]?.imageUrl ?? null}
                    name={p.name}
                    price={p.finalPrice}
                    originalPrice={p.price}
                    discountPercent={p.discountPercent}
                    subtitle={p.shop?.name}
                    stockLabel={stockLabelFor(p)}
                  />
                </Reveal>
              ))}
            </div>
          </section>
        </Reveal>
      )}

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-2">
          <div className="min-w-48 flex-1">
            <Input
              placeholder="Tìm sản phẩm..."
              value={filters.search}
              onChange={(e) => {
                const next = { ...filters, search: e.target.value, page: 1 };
                setFilters(next);
                syncQuery(next);
              }}
            />
          </div>
          <Select
            value={filters.categoryId}
            onChange={(e) => {
              const next = { ...filters, categoryId: e.target.value, page: 1 };
              setFilters(next);
              syncQuery(next);
            }}
            className="w-44"
          >
            <option value="">Tất cả danh mục</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input
            type="number"
            value={filters.minPrice}
            onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value, page: 1 }))}
            placeholder="Giá từ"
            className="w-28"
          />
          <Input
            type="number"
            value={filters.maxPrice}
            onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value, page: 1 }))}
            placeholder="Đến"
            className="w-28"
          />
          <Select
            value={filters.sort}
            onChange={(e) => {
              const next = { ...filters, sort: e.target.value as Filters["sort"], page: 1 };
              setFilters(next);
              syncQuery(next);
            }}
            className="w-40"
          >
            <option value="newest">Mới nhất</option>
            <option value="price_asc">Giá thấp → cao</option>
            <option value="price_desc">Giá cao → thấp</option>
            <option value="name">Tên A→Z</option>
          </Select>
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-700 transition hover:border-rose-300 hover:bg-rose-50/50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800">
            <input
              type="checkbox"
              checked={filters.discountedOnly}
              onChange={(e) => {
                const next = { ...filters, discountedOnly: e.target.checked, page: 1 };
                setFilters(next);
                syncQuery(next);
              }}
              className="h-4 w-4 accent-rose-600"
            />
            Đang khuyến mãi
          </label>
          {(filters.search !== "" || filters.categoryId !== "" || filters.minPrice !== "" || filters.maxPrice !== "" || filters.sort !== "newest" || filters.discountedOnly) && (
            <button
              type="button"
              onClick={() => {
                const next: Filters = { search: "", categoryId: "", minPrice: "", maxPrice: "", sort: "newest", discountedOnly: false, page: 1 };
                setFilters(next);
                router.replace("/products");
              }}
              className="rounded-full border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Xóa lọc
            </button>
          )}
        </div>
        {filters.categoryId !== "" && (
          <div className="mt-2">
            {categories.find((c) => c.id === filters.categoryId) != null && (
              <Badge tone="info">{categories.find((c) => c.id === filters.categoryId)!.name}</Badge>
            )}
          </div>
        )}
      </Card>

      {error != null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      {data == null && error == null && (
        <>
          <LoadingState label="Đang tải sản phẩm..." />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[3/4]" />
            ))}
          </div>
        </>
      )}

      {data != null && data.length > 0 && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {activeSearch ? (
                <>Kết quả cho “<span className="text-zinc-950 dark:text-zinc-50">{filters.search}</span>”</>
              ) : (
                <>Tất cả sản phẩm</>
              )}
            </p>
            <p className="text-sm text-zinc-500">
              {total} sản phẩm · trang {Math.min(filters.page, totalPages)} / {totalPages}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {data.map((p) => (
              <ProductCard
                key={p.id}
                href={`/products/${p.id}`}
                image={p.images?.[0]?.imageUrl ?? null}
                name={p.name}
                price={p.finalPrice}
                originalPrice={p.price}
                discountPercent={p.discountPercent}
                subtitle={p.shop?.name}
                stockLabel={stockLabelFor(p)}
              />
            ))}
          </div>
          <Pagination
            page={filters.page}
            totalPages={totalPages}
            total={total}
            onChange={(page) => setFilters((f) => ({ ...f, page }))}
            unitLabel="sản phẩm"
          />
        </>
      )}

      {data != null && data.length === 0 && error == null && (
        <EmptyState
          title="Không tìm thấy sản phẩm"
          description={filters.search !== "" ? `Không có kết quả cho “${filters.search}”. Thử từ khóa khác hoặc xóa bộ lọc.` : "Thử điều chỉnh bộ lọc hoặc xem tất cả sản phẩm."}
          icon="🔍"
          action={filters.search !== "" || filters.categoryId !== "" ? <LinkButton href="/products" variant="outline" size="sm">Xem tất cả sản phẩm</LinkButton> : undefined}
        />
      )}

      <p className="text-center text-xs text-zinc-400">
        Tất cả giá hiển thị là giá niêm yết. Khuyến mãi và phí vận chuyển áp dụng ở bước thanh toán.
      </p>
    </div>
  );
}
