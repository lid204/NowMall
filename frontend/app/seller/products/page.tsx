"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, sellerApi, type Category, type Product } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

export default function SellerProductsPage() {
  const { user, loading } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pageState, setPageState] = useState<"loading" | "ready" | "blocked">("loading");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    name: string;
    price: string;
    categoryId: string;
    description: string;
    quantity: string;
    images: string;
  }>({ name: "", price: "", categoryId: "", description: "", quantity: "", images: "" });

  const load = async () => {
    try {
      const [mine, cats] = await Promise.all([sellerApi.listProducts(), catalogApi.categories()]);
      setProducts(mine.data);
      setCategories(cats);
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "SELLER") {
      setPageState("blocked");
      return;
    }
    setPageState("ready");
    void load();
  }, [loading, user]);

  if (loading || pageState === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  }
  if (pageState === "blocked") {
    return (
      <div className="p-8 text-center text-sm">
        Chỉ SELLER mới xem trang này. <Link href="/login" className="underline">Đăng nhập</Link>
      </div>
    );
  }

  const resetForm = () => {
    setForm({ name: "", price: "", categoryId: "", description: "", quantity: "", images: "" });
    setEditingId(null);
    setCreating(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const images =
        form.images.trim() === ""
          ? undefined
          : form.images
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
      if (editingId == null) {
        await sellerApi.createProduct({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          price: form.price.trim(),
          categoryId: form.categoryId,
          quantity: form.quantity.trim() === "" ? undefined : Number(form.quantity),
          images,
        });
      } else {
        await sellerApi.updateProduct(editingId, {
          name: form.name.trim() || undefined,
          description: form.description || undefined,
          price: form.price.trim() || undefined,
          categoryId: form.categoryId || undefined,
        });
        // separate quantity/image updates are via inventory/image APIs
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Quản lý sản phẩm — Seller</h1>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => {
            setCreating(true);
            setEditingId(null);
            setForm({ name: "", price: "", categoryId: categories[0]?.id ?? "", description: "", quantity: "10", images: "" });
          }}
          className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Tạo sản phẩm
        </button>
        <Link href="/seller/shop" className="text-sm self-center underline">
          Shop của tôi
        </Link>
        <Link href="/seller/inventory" className="text-sm self-center underline">
          Quản lý kho
        </Link>
      </div>

      {(creating || editingId != null) && (
        <form onSubmit={submit} className="mt-6 max-w-lg space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <label className="block">
            <span className="text-sm">Tên</span>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-sm">Giá (VND, ví dụ 199000 hoặc 199000.50)</span>
            <input value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-sm">Category</span>
            <select value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))} className="mt-1 w-full rounded border px-3 py-2 text-sm">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm">Mô tả</span>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={2} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
          </label>
          {editingId == null && (
            <>
              <label className="block">
                <span className="text-sm">Số lượng khởi tạo</span>
                <input value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </label>
              <label className="block">
                <span className="text-sm">Image URLs (phân tách bằng dấu phẩy)</span>
                <input value={form.images} onChange={(e) => setForm((f) => ({ ...f, images: e.target.value }))} className="mt-1 w-full rounded border px-3 py-2 text-sm" />
              </label>
            </>
          )}
          {error != null && <p className="text-sm text-rose-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">
              {editingId == null ? "Tạo" : "Cập nhật"}
            </button>
            <button type="button" onClick={resetForm} className="rounded-full border px-4 py-1.5 text-sm">
              Hủy
            </button>
          </div>
        </form>
      )}

      {error != null && !(creating || editingId != null) && <p className="mt-4 text-sm text-rose-600">{error}</p>}

      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Tên</th>
              <th className="px-4 py-2">Giá</th>
              <th className="px-4 py-2">Trạng thái</th>
              <th className="px-4 py-2">Kho</th>
              <th className="px-4 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="px-4 py-2">
                  <Link href={`/products/${p.id}`} className="underline">
                    {p.name}
                  </Link>
                </td>
                <td className="px-4 py-2 text-zinc-600 dark:text-zinc-400">{fmtPrice(p.price)}</td>
                <td className="px-4 py-2">{p.status}</td>
                <td className="px-4 py-2">{p.inventory != null ? `${p.inventory.quantity}` : "—"}</td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(p.id);
                        setCreating(false);
                        setForm({
                          name: p.name,
                          price: p.price,
                          categoryId: p.categoryId,
                          description: p.description ?? "",
                          quantity: "",
                          images: "",
                        });
                      }}
                      className="rounded border px-2 py-1 text-xs"
                    >
                      Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sellerApi
                          .updateProductStatus(p.id, p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE")
                          .then(() => load())
                          .catch((err: { message?: string }) => setError(err?.message ?? "Lỗi"))
                      }
                      className="rounded border px-2 py-1 text-xs"
                    >
                      {p.status === "ACTIVE" ? "Hạ" : "Kích hoạt"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        sellerApi
                          .deleteProduct(p.id)
                          .then(() => load())
                          .catch((err: { message?: string }) => setError(err?.message ?? "Lỗi"))
                      }
                      className="rounded border px-2 py-1 text-xs text-rose-600"
                    >
                      Xóa mềm
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-zinc-500">
                  Chưa có sản phẩm.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
