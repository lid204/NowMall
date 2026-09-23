"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { RequireRole } from "../../../components/require-role";
import { adminApi } from "../../../lib/api";

interface Row {
  id: string;
  productId: string;
  quantity: number;
  reservedQuantity: number;
  product?: { id: string; name: string; shop?: { id: string; name: string } };
}

export default function AdminInventoryPage() {
  return (
    <RequireRole role="ADMIN">
      <AdminInventoryInner />
    </RequireRole>
  );
}

function AdminInventoryInner() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});

  const load = async () => {
    try {
      const res = await adminApi.inventory();
      setRows(res as Row[]);
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async (productId: string) => {
    setError(null);
    try {
      const v = edits[productId];
      if (v == null || v.trim() === "") return;
      await adminApi.updateInventory(productId, Number(v));
      await load();
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Admin — Kho hàng toàn hệ thống</h1>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Sản phẩm</th>
              <th className="px-4 py-2">Shop</th>
              <th className="px-4 py-2">Tồn kho</th>
              <th className="px-4 py-2">Reserved</th>
              <th className="px-4 py-2">Cập nhật</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="px-4 py-2">{r.product?.name ?? r.productId}</td>
                <td className="px-4 py-2 text-xs text-zinc-500">{r.product?.shop?.name ?? "—"}</td>
                <td className="px-4 py-2">{r.quantity}</td>
                <td className="px-4 py-2">{r.reservedQuantity}</td>
                <td className="px-4 py-2">
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={edits[r.productId] ?? String(r.quantity)}
                      onChange={(e) => setEdits((s) => ({ ...s, [r.productId]: e.target.value }))}
                      className="w-24 rounded border px-2 py-1 text-sm dark:border-zinc-700"
                    />
                    <button
                      type="button"
                      onClick={() => void save(r.productId)}
                      className="rounded bg-zinc-900 px-3 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                    >
                      Lưu
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-zinc-500">
                  Chưa có inventory nào.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
