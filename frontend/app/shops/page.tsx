"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, type Shop } from "../../lib/api";

export default function ShopsPage() {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void catalogApi
      .shops()
      .then(setShops)
      .catch((err) => {
        setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Lỗi tải shops");
        setShops([]);
      });
  }, []);

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Danh sách Shop</h1>
      {error != null && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      {shops == null && error == null && <p className="mt-4 text-sm text-zinc-500">Đang tải...</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shops?.map((s) => (
          <Link
            key={s.id}
            href={`/shops/${s.id}`}
            className="rounded-xl border border-zinc-200 bg-white p-4 transition hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950"
          >
            <div className="flex items-center gap-3">
              {s.logo != null && s.logo !== "" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.logo} alt="" className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-xs dark:bg-zinc-900">
                  S
                </div>
              )}
              <div>
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-zinc-500">/{s.slug}</p>
              </div>
            </div>
            {s.description != null && (
              <p className="mt-2 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{s.description}</p>
            )}
            <p className="mt-2 text-xs text-emerald-600">{s.status}</p>
          </Link>
        ))}
      </div>
      {shops != null && shops.length === 0 && error == null && (
        <p className="mt-6 text-center text-sm text-zinc-500">Chưa có shop nào.</p>
      )}
    </div>
  );
}
