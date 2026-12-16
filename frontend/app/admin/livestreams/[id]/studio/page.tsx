/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import {
  adminApi,
  adminLivestreamsApi,
  livestreamsApi,
  type Livestream,
  type Product,
  type ProductDiscountInput,
  type Shop,
} from "../../../../../lib/api";
import { errMsg } from "../../../../../lib/format";
import { ErrorState, LoadingState, PageHeader, Select, Input, Button } from "../../../../../components/ui";
import { StudioShell } from "../../../../../components/studio/studio-shell";

export default function AdminStudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [livestream, setLivestream] = useState<Livestream | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const stream = await livestreamsApi.get(id);
      setLivestream(stream);
      setError(null);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được phòng điều khiển."));
      setLivestream(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Load shops for the filter (best-effort).
  useEffect(() => {
    let cancelled = false;
    adminApi
      .shops()
      .then((s) => {
        if (!cancelled) setShops(s.data);
      })
      .catch(() => {
        if (!cancelled) setShops([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce the search box so each keystroke does not refetch page 1.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadProducts = useCallback(
    async (nextPage: number, append: boolean) => {
      setLoadingProducts(true);
      try {
        const r = await adminApi.products({
          status: "ACTIVE",
          shopId: shopId || undefined,
          search: debouncedSearch.trim() || undefined,
          page: nextPage,
          limit: 50,
        });
        setProducts((prev) => (append ? [...prev, ...r.data] : r.data));
        setPage(r.meta.page);
        setTotalPages(r.meta.totalPages);
        setProductsError(null);
      } catch (err: unknown) {
        setProductsError(errMsg(err, "Không tải được danh sách sản phẩm."));
        if (!append) setProducts([]);
      } finally {
        setLoadingProducts(false);
      }
    },
    [shopId, debouncedSearch],
  );

  // Only SUPER streams expose the product picker — monitoring a SHOP stream is
  // read-only, so no catalog fetch happens there.
  const isSuper = livestream?.type === "SUPER";

  // Reset to first page whenever filters change.
  useEffect(() => {
    if (!isSuper) return;
    void loadProducts(1, false);
  }, [loadProducts, isSuper]);

  const attach = useCallback(
    async (productId: string) => {
      await livestreamsApi.adminAttachProduct(id, productId);
    },
    [id],
  );

  const end = useCallback(async () => {
    if (livestream?.type === "SUPER") {
      await livestreamsApi.adminEnd(id);
    } else {
      await adminLivestreamsApi.forceEnd(id);
    }
    await load();
  }, [id, livestream?.type, load]);

  const updateDiscount = useCallback(async (productId: string, input: ProductDiscountInput) => {
    const updated = await adminApi.updateProductDiscount(productId, input);
    setProducts((previous) => previous.map((product) => (product.id === updated.id ? updated : product)));
    return updated;
  }, []);

  const clearDiscount = useCallback(async (productId: string) => {
    const updated = await adminApi.clearProductDiscount(productId);
    setProducts((previous) => previous.map((product) => (product.id === updated.id ? updated : product)));
    return updated;
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Phòng điều khiển" description="Đang tải thông tin livestream…" />
        <LoadingState label="Đang tải phòng điều khiển..." />
      </div>
    );
  }

  if (error != null || livestream == null) {
    return (
      <div className="space-y-6">
        <PageHeader title="Phòng điều khiển" description="Điều khiển phiên phát trực tiếp." />
        <ErrorState message={error ?? "Không tìm thấy livestream."} onRetry={() => void load()} />
        <p className="text-sm">
          <Link href="/admin/livestreams" className="underline">
            Quay lại Super Live
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Phòng điều khiển"
        description={`${livestream.type === "SUPER" ? "Super Live" : `Livestream ${livestream.shop?.name ?? ""}`} — ${livestream.title}`}
      />
      {livestream.type === "SUPER" && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-500">Tìm kiếm</label>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tên sản phẩm…"
            />
          </div>
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-500">Shop</label>
            <Select value={shopId} onChange={(e) => setShopId(e.target.value)}>
              <option value="">Tất cả shop</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          {page < totalPages && (
            <Button
              variant="outline"
              size="sm"
              loading={loadingProducts}
              onClick={() => void loadProducts(page + 1, true)}
            >
              Tải thêm
            </Button>
          )}
        </div>
      )}
      <StudioShell
        key={livestream.id}
        livestream={livestream}
        products={products}
        onAttach={attach}
        onEnd={end}
        onStreamStatusChange={(status) =>
          setLivestream((previous) =>
            previous == null ? previous : { ...previous, status },
          )
        }
        onQueryChange={setSearch}
        canPin={livestream.type === "SUPER"}
        onUpdateDiscount={updateDiscount}
        onClearDiscount={clearDiscount}
        canDiscount={livestream.type === "SUPER"}
        productsError={productsError}
        onRetryProducts={() => void loadProducts(1, false)}
      />
    </div>
  );
}
