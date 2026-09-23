"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { RequireRole } from "../../../components/require-role";
import { adminApi, type Shop } from "../../../lib/api";

export default function AdminShopsPage() {
  return (
    <RequireRole role="ADMIN">
      <AdminShopsInner />
    </RequireRole>
  );
}

function AdminShopsInner() {
  const [shops, setShops] = useState<Shop[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = async () => {
    try {
      const res = await adminApi.shops(filter || undefined);
      setShops(res);
    } catch (err) {
      setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi");
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Admin — Shops</h1>
      <div className="mt-4">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded border px-3 py-2 text-sm dark:border-zinc-700"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="PENDING">PENDING</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="SUSPENDED">SUSPENDED</option>
        </select>
      </div>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2">Tên</th>
              <th className="px-4 py-2">Slug</th>
              <th className="px-4 py-2">Trạng thái</th>
              <th className="px-4 py-2">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shops.map((s) => (
              <tr key={s.id} className="border-t border-zinc-200 dark:border-zinc-800">
                <td className="px-4 py-2">{s.name}</td>
                <td className="px-4 py-2 text-xs text-zinc-500">{s.slug}</td>
                <td className="px-4 py-2">{s.status}</td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap gap-1">
                    {(["PENDING", "ACTIVE", "SUSPENDED"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={st === s.status}
                        onClick={() =>
                          adminApi
                            .updateShopStatus(s.id, st)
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
            {shops.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                  Không có shop với trạng thái này.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
