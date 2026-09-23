"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import Link from "next/link";
import { sellerApi, type Product } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

export default function SellerInventoryPage() {
  const { user, loading } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pageState, setPageState] = useState<"loading" | "ready" | "blocked">("loading");
  const [edits, setEdits] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const mine = await sellerApi.listProducts({ limit: 100 });
      setProducts(mine.data);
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

  const save = async (productId: string) => {
    setError(null);
    try {
      const v = edits[productId];
      if (v == null || v.trim() === "") return;
      await sellerApi.updateInventory(productId, Number(v));
      await load();
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Kho hàng — Seller</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Phase 3 chưa có checkout, chỉ chỉnh số lượng tồn kho.
      </p>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Sản phẩm</th>
              <th className="px-4 py-2">Tồn kho</th>
              <th className="px-4 py-2">Reserved</th>
              <th className="px-4 py-2">Cập nhật</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="px-4 py-2">{p.name}</td>
                <td className="px-4 py-2">{p.inventory?.quantity ?? 0}</td>
                <td className="px-4 py-2">{p.inventory?.reservedQuantity ?? 0}</td>
                <td className="px-4 py-2">
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={edits[p.id] ?? String(p.inventory?.quantity ?? 0)}
                      onChange={(e) => setEdits((s) => ({ ...s, [p.id]: e.target.value }))}
                      className="w-24 rounded border px-2 py-1 text-sm dark:border-zinc-700"
                    />
                    <button
                      type="button"
                      onClick={() => void save(p.id)}
                      className="rounded bg-zinc-900 px-3 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      Lưu
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                  Chưa có sản phẩm.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Link href="/seller/products" className="mt-4 inline-block text-sm underline">
        ← Quản lý sản phẩm
      </Link>
    </div>
  );
}
