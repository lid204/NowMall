"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminApi, catalogApi, type Category, type Product, type ProductDiscountInput } from "../../../lib/api";
import { errMsg, PRODUCT_STATUS_LABELS } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
  TD,
  TH,
  useToast,
} from "../../../components/ui";
import { DiscountEditor, ProductPrice } from "../../../components/product-pricing";

const PRODUCT_STATUSES = ["DRAFT", "ACTIVE", "INACTIVE"] as const;

function statusTone(s: string): "neutral" | "success" | "warning" {
  if (s === "ACTIVE") return "success";
  if (s === "INACTIVE") return "neutral";
  return "warning";
}

export default function AdminProductsPage() {
  const { push } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [actingId, setActingId] = useState<string | null>(null);
  const [discountTarget, setDiscountTarget] = useState<Product | "all" | null>(null);
  const requestIdRef = useRef(0);

  const LIMIT = 20;

  useEffect(() => {
    void catalogApi
      .categories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  // Tìm kiếm trực tiếp sau 300ms; mỗi lần từ khóa thay đổi quay về trang đầu.
  useEffect(() => {
    // Invalidate any in-flight query immediately, before the next debounced request starts.
    requestIdRef.current += 1;
    const trimmed = search.trim();
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminApi
      .products({
        status: status || undefined,
        search: debouncedSearch || undefined,
        page,
        limit: LIMIT,
      })
      .then((res) => {
        if (cancelled || requestId !== requestIdRef.current) return;
        setProducts(res.data);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled || requestId !== requestIdRef.current) return;
        setError(errMsg(err, "Không thể tải danh sách sản phẩm"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, page, refresh, debouncedSearch]);

  const changeStatus = async (id: string, st: string) => {
    setActingId(id);
    setError(null);
    try {
      await adminApi.updateProductStatus(id, st);
      push("success", `Đã chuyển sản phẩm sang ${PRODUCT_STATUS_LABELS[st] ?? st}`);
      setRefresh((v) => v + 1);
    } catch (err: unknown) {
      const m = errMsg(err, "Đổi trạng thái thất bại");
      setError(m);
      push("error", m);
    } finally {
      setActingId(null);
    }
  };

  const saveDiscount = async (input: ProductDiscountInput) => {
    try {
      if (discountTarget === "all") {
        const result = await adminApi.updateAllProductDiscounts(input);
        push("success", `Đã áp dụng giảm giá cho ${result.count} sản phẩm.`);
      } else if (discountTarget != null) {
        await adminApi.updateProductDiscount(discountTarget.id, input);
        push("success", `Đã cập nhật giảm giá cho “${discountTarget.name}”.`);
      }
      setDiscountTarget(null);
      setRefresh((value) => value + 1);
    } catch (err: unknown) {
      const message = errMsg(err, "Cập nhật giảm giá thất bại");
      setError(message);
      push("error", message);
      throw err;
    }
  };

  const clearDiscount = async () => {
    try {
      if (discountTarget === "all") {
        const result = await adminApi.clearAllProductDiscounts();
        push("success", `Đã gỡ giảm giá khỏi ${result.count} sản phẩm.`);
      } else if (discountTarget != null) {
        await adminApi.clearProductDiscount(discountTarget.id);
        push("success", `Đã gỡ giảm giá khỏi “${discountTarget.name}”.`);
      }
      setDiscountTarget(null);
      setRefresh((value) => value + 1);
    } catch (err: unknown) {
      const message = errMsg(err, "Gỡ giảm giá thất bại");
      setError(message);
      push("error", message);
      throw err;
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Sản phẩm"
        description="Quản lý sản phẩm toàn sàn — lọc theo trạng thái, tìm kiếm và phê duyệt trạng thái."
        actions={<Button size="sm" variant="outline" onClick={() => setDiscountTarget("all")}>Giảm giá toàn sàn</Button>}
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Input
              label="Tìm kiếm"
              placeholder="Tên sản phẩm..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="w-44">
            <Select label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">Tất cả trạng thái</option>
              <option value="DRAFT">Nháp</option>
              <option value="ACTIVE">Đang bán</option>
              <option value="INACTIVE">Tạm tắt</option>
            </Select>
          </div>
        </div>
        {categories.length > 0 && (
          <p className="mt-2 text-xs text-zinc-500">
            {categories.length} danh mục · sản phẩm hiển thị kèm shop sở hữu.
          </p>
        )}
      </Card>

      {error != null && <Alert tone="error" onClose={() => setError(null)}>{error}</Alert>}

      {loading ? (
        <>
          <LoadingState label="Đang tải sản phẩm..." />
          <div className="grid gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </>
      ) : products.length === 0 ? (
        <EmptyState
          title="Không có sản phẩm nào"
          description={search || status ? "Thử điều chỉnh bộ lọc hoặc từ khóa tìm kiếm." : "Chưa có sản phẩm nào trong hệ thống."}
          icon="📦"
        />
      ) : (
        <>
          <p className="text-sm text-zinc-500">
            {total.toLocaleString("vi-VN")} sản phẩm · trang {page} / {totalPages}
          </p>

          {/* Card list on mobile, table on desktop */}
          <div className="space-y-3 md:hidden">
            {products.map((p) => (
              <Card key={p.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/products/${p.id}`} className="min-w-0 text-sm font-medium text-zinc-900 hover:underline dark:text-zinc-100">
                    {p.name}
                  </Link>
                  <Badge tone={statusTone(p.status)}>{PRODUCT_STATUS_LABELS[p.status] ?? p.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-zinc-500">{p.shop?.name ?? p.shopId}</p>
                <ProductPrice product={p} size="sm" className="mt-2" showEndsAt />
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setDiscountTarget(p)}>Giảm giá</Button>
                  {PRODUCT_STATUSES.map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={st === p.status ? "secondary" : "outline"}
                      disabled={st === p.status || actingId === p.id}
                      onClick={() => void changeStatus(p.id, st)}
                    >
                      {PRODUCT_STATUS_LABELS[st]}
                    </Button>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Table className="hidden md:block">
            <thead>
              <tr>
                <TH>Tên sản phẩm</TH>
                <TH>Giá</TH>
                <TH>Trạng thái</TH>
                <TH>Cửa hàng</TH>
                <TH>Thao tác</TH>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <TD>
                    <Link href={`/products/${p.id}`} className="font-medium text-zinc-900 hover:underline dark:text-zinc-100">
                      {p.name}
                    </Link>
                  </TD>
                  <TD><ProductPrice product={p} size="sm" showEndsAt /></TD>
                  <TD>
                    <Badge tone={statusTone(p.status)}>{PRODUCT_STATUS_LABELS[p.status] ?? p.status}</Badge>
                  </TD>
                  <TD className="text-xs text-zinc-500">{p.shop?.name ?? p.shopId}</TD>
                  <TD>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => setDiscountTarget(p)}>Giảm giá</Button>
                      {PRODUCT_STATUSES.map((st) => (
                        <Button
                          key={st}
                          size="sm"
                          variant={st === p.status ? "secondary" : "outline"}
                          disabled={st === p.status || actingId === p.id}
                          onClick={() => void changeStatus(p.id, st)}
                        >
                          {PRODUCT_STATUS_LABELS[st]}
                        </Button>
                      ))}
                    </div>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>

          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="sản phẩm" />
        </>
      )}

      {error != null && products.length > 0 && <ErrorState message={error} onRetry={() => setRefresh((v) => v + 1)} />}

      {discountTarget != null && (
        <DiscountEditor
          key={discountTarget === "all" ? "all" : discountTarget.id}
          title={discountTarget === "all" ? "Giảm giá toàn sàn" : `Giảm giá “${discountTarget.name}”`}
          description={discountTarget === "all" ? "Áp dụng cùng một mức giảm cho mọi sản phẩm trên sàn. Thao tác này ghi đè các mức giảm hiện có." : <ProductPrice product={discountTarget} size="sm" showEndsAt />}
          initial={discountTarget === "all" ? undefined : discountTarget}
          onClose={() => setDiscountTarget(null)}
          onSubmit={saveDiscount}
          onClear={clearDiscount}
        />
      )}
    </div>
  );
}
