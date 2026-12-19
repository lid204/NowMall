"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { catalogApi, sellerApi, type Category, type Paged, type Product, type ProductDiscountInput, type ProductImage } from "../../../lib/api";
import { errMsg, PRODUCT_STATUS_LABELS, statusLabel } from "../../../lib/format";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LinkButton,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  Skeleton,
  Table,
  TD,
  TH,
  Textarea,
  useToast,
} from "../../../components/ui";
import { DiscountEditor, ProductPrice } from "../../../components/product-pricing";

const STATUS_TONE: Record<string, "success" | "warning" | "neutral"> = {
  ACTIVE: "success",
  DRAFT: "warning",
  INACTIVE: "neutral",
};

type FormState = {
  name: string;
  price: string;
  categoryId: string;
  description: string;
  quantity: string;
  images: string;
};

const EMPTY_FORM: FormState = { name: "", price: "", categoryId: "", description: "", quantity: "", images: "" };

function ProductThumb({ product }: { product: Product }) {
  const src = product.images?.[0]?.imageUrl;
  if (!src) {
    return (
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-zinc-50 text-[10px] text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
      >
        Ảnh
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      className="h-10 w-10 shrink-0 rounded-lg border border-zinc-200 object-cover dark:border-zinc-800"
    />
  );
}

export default function SellerProductsPage() {
  const { push } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [meta, setMeta] = useState<Paged<Product>["meta"] | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [discountTarget, setDiscountTarget] = useState<Product | "all" | null>(null);

  const [editImages, setEditImages] = useState<ProductImage[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [imagesError, setImagesError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  const [addingImage, setAddingImage] = useState(false);
  const [deletingImageId, setDeletingImageId] = useState<string | null>(null);
  const editImagesRequest = useRef(0);
  const editingIdRef = useRef<string | null>(null);

  const refreshEditingProduct = useCallback(async (productId: string) => {
    const requestId = ++editImagesRequest.current;
    setImagesLoading(true);
    setImagesError(null);
    try {
      const fresh = await sellerApi.getProduct(productId);
      if (editImagesRequest.current !== requestId) return;
      const images = fresh.images ?? [];
      setEditImages(images);
      setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, images } : p)));
    } catch (err: unknown) {
      if (editImagesRequest.current !== requestId) return;
      setImagesError(errMsg(err, "Không tải được ảnh sản phẩm."));
    } finally {
      if (editImagesRequest.current === requestId) setImagesLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mine, cats] = await Promise.all([
        sellerApi.listProducts({ page, limit: 20, ...(search ? { search } : {}) }),
        catalogApi.categories().catch(() => [] as Category[]),
      ]);
      let data = mine.data;
      // Client-side status filter (API doesn't filter by status for seller)
      if (statusFilter) data = data.filter((p) => p.status === statusFilter);
      setProducts(data);
      setMeta(mine.meta);
      setCategories(cats);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được sản phẩm."));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (cancelled) return;
      await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const resetImageState = () => {
    editImagesRequest.current += 1;
    setEditImages([]);
    setImagesLoading(false);
    setImagesError(null);
    setImageUrl("");
    setAddingImage(false);
    setDeletingImageId(null);
  };

  const closeForm = () => {
    editingIdRef.current = null;
    resetImageState();
    setShowForm(false);
    setEditingId(null);
  };

  const openCreate = () => {
    editingIdRef.current = null;
    resetImageState();
    setEditingId(null);
    setForm({ ...EMPTY_FORM, categoryId: categories[0]?.id ?? "", quantity: "10" });
    setShowForm(true);
  };

  const openEdit = (p: Product) => {
    editingIdRef.current = p.id;
    setEditingId(p.id);
    setForm({ name: p.name, price: p.price, categoryId: p.categoryId, description: p.description ?? "", quantity: "", images: "" });
    setEditImages(p.images ?? []);
    setImagesError(null);
    setImageUrl("");
    setShowForm(true);
    void refreshEditingProduct(p.id);
  };

  const handleAddImage = async () => {
    if (editingId == null) return;
    const url = imageUrl.trim();
    if (url === "") {
      push("error", "Vui lòng nhập URL ảnh.");
      return;
    }
    if (url.length > 500) {
      push("error", "URL ảnh tối đa 500 ký tự.");
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("unsupported protocol");
    } catch {
      push("error", "URL ảnh phải là đường dẫn http:// hoặc https:// hợp lệ.");
      return;
    }
    setAddingImage(true);
    const productId = editingId;
    try {
      await sellerApi.addImage(productId, { imageUrl: url });
      push("success", "Đã thêm ảnh sản phẩm.");
      if (editingIdRef.current !== productId) return;
      setImageUrl("");
      await refreshEditingProduct(productId);
    } catch (err: unknown) {
      push("error", errMsg(err, "Thêm ảnh thất bại."));
    } finally {
      setAddingImage(false);
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    if (editingId == null) return;
    const productId = editingId;
    setDeletingImageId(imageId);
    try {
      await sellerApi.deleteImage(productId, imageId);
      push("success", "Đã xóa ảnh sản phẩm.");
      if (editingIdRef.current !== productId) return;
      await refreshEditingProduct(productId);
    } catch (err: unknown) {
      push("error", errMsg(err, "Xóa ảnh thất bại."));
    } finally {
      setDeletingImageId(null);
    }
  };

  const doSubmit = async () => {
    if (editingId == null && !form.name.trim()) {
      push("error", "Vui lòng nhập tên sản phẩm.");
      return;
    }
    if (editingId == null && !form.price.trim()) {
      push("error", "Vui lòng nhập giá.");
      return;
    }
    if (editingId == null && !form.categoryId) {
      push("error", "Vui lòng chọn danh mục.");
      return;
    }
    setSubmitting(true);
    try {
      const images =
        form.images.trim() === ""
          ? undefined
          : form.images.split(",").map((s) => s.trim()).filter(Boolean);
      if (editingId == null) {
        await sellerApi.createProduct({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          price: form.price.trim(),
          categoryId: form.categoryId,
          quantity: form.quantity.trim() === "" ? undefined : Number(form.quantity),
          images,
        });
        push("success", "Đã tạo sản phẩm.");
      } else {
        await sellerApi.updateProduct(editingId, {
          name: form.name.trim() || undefined,
          description: form.description || undefined,
          price: form.price.trim() || undefined,
          categoryId: form.categoryId || undefined,
        });
        push("success", "Đã cập nhật sản phẩm.");
      }
      setForm(EMPTY_FORM);
      closeForm();
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Thao tác thất bại."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (p: Product) => {
    const next = p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    setTogglingId(p.id);
    try {
      await sellerApi.updateProductStatus(p.id, next);
      push("success", next === "ACTIVE" ? "Đã kích hoạt sản phẩm." : "Đã tạm tắt sản phẩm.");
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Đổi trạng thái thất bại."));
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (confirmDeleteId == null) return;
    setDeleting(true);
    try {
      await sellerApi.deleteProduct(confirmDeleteId);
      push("success", "Đã xóa sản phẩm.");
      setConfirmDeleteId(null);
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Xóa thất bại."));
    } finally {
      setDeleting(false);
    }
  };

  const saveDiscount = async (input: ProductDiscountInput) => {
    try {
      if (discountTarget === "all") {
        const result = await sellerApi.updateAllProductDiscounts(input);
        push("success", `Đã áp dụng giảm giá cho ${result.count} sản phẩm.`);
      } else if (discountTarget != null) {
        await sellerApi.updateProductDiscount(discountTarget.id, input);
        push("success", `Đã cập nhật giảm giá cho “${discountTarget.name}”.`);
      }
      setDiscountTarget(null);
      await load();
    } catch (err: unknown) {
      const message = errMsg(err, "Cập nhật giảm giá thất bại.");
      push("error", message);
      throw err;
    }
  };

  const clearDiscount = async () => {
    try {
      if (discountTarget === "all") {
        const result = await sellerApi.clearAllProductDiscounts();
        push("success", `Đã gỡ giảm giá khỏi ${result.count} sản phẩm.`);
      } else if (discountTarget != null) {
        await sellerApi.clearProductDiscount(discountTarget.id);
        push("success", `Đã gỡ giảm giá khỏi “${discountTarget.name}”.`);
      }
      setDiscountTarget(null);
      await load();
    } catch (err: unknown) {
      const message = errMsg(err, "Gỡ giảm giá thất bại.");
      push("error", message);
      throw err;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sản phẩm"
        description="Quản lý sản phẩm của shop — tạo, sửa, đổi trạng thái và xóa."
        actions={
          <>
            <Button size="sm" onClick={openCreate}>
              + Tạo sản phẩm
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDiscountTarget("all")}>
              Giảm giá hàng loạt
            </Button>
            <LinkButton href="/seller/inventory" variant="outline" size="sm">
              Kho hàng
            </LinkButton>
            <LinkButton href="/seller/shop" variant="ghost" size="sm">
              Shop
            </LinkButton>
          </>
        }
      />

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <div className="min-w-48 flex-1">
            <Input placeholder="Tìm theo tên..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            aria-label="Lọc theo trạng thái"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="ACTIVE">Đang bán</option>
            <option value="DRAFT">Nháp</option>
            <option value="INACTIVE">Tạm tắt</option>
          </select>
        </div>
      </Card>

      {error != null && <ErrorState message={error} onRetry={() => void load()} />}

      {loading ? (
        <>
          <LoadingState label="Đang tải sản phẩm..." />
          <Skeleton className="h-64 w-full" />
        </>
      ) : products.length === 0 && error == null ? (
        <EmptyState
          title={search || statusFilter ? "Không tìm thấy sản phẩm" : "Chưa có sản phẩm"}
          description={search || statusFilter ? "Thử đổi từ khóa hoặc bộ lọc." : "Tạo sản phẩm đầu tiên để bắt đầu bán hàng."}
          icon="📦"
          action={<Button size="sm" onClick={openCreate}>Tạo sản phẩm</Button>}
        />
      ) : (
        <>
          {/* Mobile cards */}
          <ul className="space-y-3 sm:hidden">
            {products.map((p) => (
              <li key={p.id}>
                <Card className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ProductThumb product={p} />
                      <Link href={`/products/${p.id}`} className="min-w-0 font-medium text-zinc-900 hover:underline dark:text-zinc-100">
                        {p.name}
                      </Link>
                    </div>
                    <Badge tone={STATUS_TONE[p.status] ?? "neutral"}>{statusLabel(PRODUCT_STATUS_LABELS, p.status)}</Badge>
                  </div>
                  <ProductPrice product={p} size="sm" className="mt-1" showEndsAt />
                  <p className="mt-1 text-xs text-zinc-500">Kho: {p.inventory != null ? String(p.inventory.quantity) : "—"} · {p.category?.name ?? ""}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => openEdit(p)}>Sửa</Button>
                    <Button variant="outline" size="sm" onClick={() => setDiscountTarget(p)}>Giảm giá</Button>
                    <Button variant="outline" size="sm" loading={togglingId === p.id} onClick={() => void handleToggleStatus(p)}>
                      {p.status === "ACTIVE" ? "Tạm tắt" : "Kích hoạt"}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteId(p.id)} className="text-rose-600">
                      Xóa
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>

          {/* Desktop table */}
          <div className="hidden sm:block">
            <Table>
              <thead>
                <tr>
                  <TH>Tên</TH>
                  <TH>Giá</TH>
                  <TH>Trạng thái</TH>
                  <TH>Kho</TH>
                  <TH>Thao tác</TH>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <ProductThumb product={p} />
                        <div className="min-w-0">
                          <Link href={`/products/${p.id}`} className="font-medium text-zinc-900 hover:underline dark:text-zinc-100">
                            {p.name}
                          </Link>
                          {p.category?.name && <p className="text-xs text-zinc-500">{p.category.name}</p>}
                        </div>
                      </div>
                    </TD>
                    <TD><ProductPrice product={p} size="sm" showEndsAt /></TD>
                    <TD>
                      <Badge tone={STATUS_TONE[p.status] ?? "neutral"}>{statusLabel(PRODUCT_STATUS_LABELS, p.status)}</Badge>
                    </TD>
                    <TD>{p.inventory != null ? String(p.inventory.quantity) : "—"}</TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        <Button variant="outline" size="sm" onClick={() => openEdit(p)}>Sửa</Button>
                    <Button variant="outline" size="sm" onClick={() => setDiscountTarget(p)}>Giảm giá</Button>
                        <Button variant="outline" size="sm" loading={togglingId === p.id} onClick={() => void handleToggleStatus(p)}>
                          {p.status === "ACTIVE" ? "Tạm tắt" : "Kích hoạt"}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteId(p.id)} className="text-rose-600 hover:bg-rose-50">
                          Xóa
                        </Button>
                      </div>
                    </TD>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          {meta != null && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} unitLabel="sản phẩm" />}
        </>
      )}

      {/* Create / Edit modal */}
      <Modal
        open={showForm}
        onClose={closeForm}
        title={editingId == null ? "Tạo sản phẩm" : "Sửa sản phẩm"}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={closeForm} disabled={submitting}>
              Hủy
            </Button>
            <Button size="sm" loading={submitting} onClick={() => void doSubmit()}>
              {editingId == null ? "Tạo" : "Cập nhật"}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); void doSubmit(); }} className="space-y-4">
          <Input label="Tên sản phẩm *" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Ví dụ: Áo thun cotton" required={editingId == null} />
          <Input label={editingId == null ? "Giá (VND) *" : "Giá (VND)"} value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} placeholder="199000" required={editingId == null} />
          <div>
            <label htmlFor="product-category" className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Danh mục {editingId == null ? "*" : ""}
            </label>
            <select
              id="product-category"
              value={form.categoryId}
              onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="">-- Chọn danh mục --</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <Textarea label="Mô tả" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={3} placeholder="Mô tả sản phẩm..." />
          {editingId == null ? (
            <>
              <Input label="Số lượng khởi tạo" type="number" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="10" />
              <Input
                label="URL ảnh (phân tách bằng dấu phẩy)"
                value={form.images}
                onChange={(e) => setForm((f) => ({ ...f, images: e.target.value }))}
                placeholder="https://..."
                hint="Hiện chỉ hỗ trợ URL ảnh http(s); chưa có API tải file ảnh từ máy."
              />
            </>
          ) : (
            <div className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Ảnh sản phẩm</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  loading={imagesLoading}
                  onClick={() => void refreshEditingProduct(editingId)}
                >
                  Làm mới
                </Button>
              </div>

              {imagesError != null && <p className="text-xs text-rose-600">{imagesError}</p>}

              {imagesLoading && editImages.length === 0 ? (
                <p className="text-xs text-zinc-500">Đang tải ảnh...</p>
              ) : editImages.length === 0 ? (
                <p className="text-xs text-zinc-500">Sản phẩm chưa có ảnh.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {editImages.map((img) => (
                    <li
                      key={img.id}
                      className="relative overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.imageUrl} alt="" loading="lazy" className="h-24 w-full object-cover" />
                      {img.isPrimary && (
                        <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                          Ảnh chính
                        </span>
                      )}
                      <div className="flex items-center justify-between gap-1 p-1.5">
                        <span className="truncate text-[10px] text-zinc-500" title={img.imageUrl}>
                          #{img.sortOrder + 1}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={deletingImageId === img.id}
                          disabled={deletingImageId != null && deletingImageId !== img.id}
                          onClick={() => void handleDeleteImage(img.id)}
                          className="h-7 px-2 text-xs text-rose-600"
                        >
                          Xóa
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <Input
                  label="Thêm ảnh bằng URL"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAddImage();
                    }
                  }}
                  placeholder="https://..."
                  disabled={addingImage}
                />
                <Button
                  size="sm"
                  className="sm:mt-6 sm:shrink-0"
                  loading={addingImage}
                  disabled={imageUrl.trim() === ""}
                  onClick={() => void handleAddImage()}
                >
                  Thêm URL
                </Button>
              </div>
              <p className="text-xs text-zinc-500">
                Backend hiện chỉ có API thêm/xóa ảnh theo URL http(s), chưa có API tải file ảnh từ máy.
              </p>
            </div>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmDeleteId != null}
        title="Xóa sản phẩm?"
        message="Sản phẩm sẽ bị xóa mềm và không hiển thị cho khách hàng nữa."
        confirmLabel="Xóa"
        danger
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDeleteId(null)}
      />

      {discountTarget != null && (
        <DiscountEditor
          key={discountTarget === "all" ? "all" : discountTarget.id}
          title={discountTarget === "all" ? "Giảm giá toàn bộ sản phẩm" : `Giảm giá “${discountTarget.name}”`}
          description={
            discountTarget === "all"
              ? "Áp dụng cùng một mức giảm cho tất cả sản phẩm của shop. Thao tác này ghi đè cấu hình giảm giá hiện có."
              : (
                <div className="space-y-1">
                  <p>Giá hiện tại: <ProductPrice product={discountTarget} size="sm" /></p>
                  <p>Giá bán luôn được máy chủ tính lại khi khách xem sản phẩm.</p>
                </div>
              )
          }
          initial={discountTarget === "all" ? undefined : discountTarget}
          onClose={() => setDiscountTarget(null)}
          onSubmit={saveDiscount}
          onClear={clearDiscount}
        />
      )}
    </div>
  );
}
