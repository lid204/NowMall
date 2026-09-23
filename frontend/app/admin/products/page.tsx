"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import { RequireRole } from "../../../components/require-role";
import { adminApi, catalogApi, type Category, type Product } from "../../../lib/api";

export default function AdminProductsPage() {
  return (
    <RequireRole role="ADMIN">
      <AdminProductsInner />
    </RequireRole>
  );
}

function AdminProductsInner() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const load = async () => {
    try {
      const [res, cats] = await Promise.all([
        adminApi.products({
          status: status || undefined,
          search: search || undefined,
          limit: 50,
        }),
        catalogApi.categories(),
      ]);
      setProducts(res.data);
      setCategories(cats);
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Admin — Products</h1>
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm kiếm..."
          className="w-56 rounded border px-3 py-2 text-sm dark:border-zinc-700"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded border px-3 py-2 text-sm dark:border-zinc-700"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="DRAFT">DRAFT</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Lọc
        </button>
      </div>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Tên</th>
              <th className="px-4 py-2">Giá</th>
              <th className="px-4 py-2">Trạng thái</th>
              <th className="px-4 py-2">Shop</th>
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
                <td className="px-4 py-2">{p.price}</td>
                <td className="px-4 py-2">{p.status}</td>
                <td className="px-4 py-2 text-xs text-zinc-500">{p.shop?.name ?? p.shopId}</td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap gap-1">
                    {(["DRAFT", "ACTIVE", "INACTIVE"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={st === p.status}
                        onClick={() =>
                          adminApi
                            .updateProductStatus(p.id, st)
                            .then(() => load())
                            .catch((err: { message?: string }) => setError(err?.message ?? "Lỗi"))
                        }
                        className="rounded border px-2 py-1 text-xs disabled:opacity-40"
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-zinc-500">
                  Không có sản phẩm nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {categories.length === 0 ? null : null}
    </div>
  );
}
