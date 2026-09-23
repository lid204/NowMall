"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, type Product, type Shop } from "../../../lib/api";

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

export default function ShopDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([catalogApi.shopById(id), catalogApi.shopProducts(id, { limit: 50 })])
      .then(([s, p]) => {
        if (cancelled) return;
        setShop(s);
        setProducts(p.data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Không tìm thấy shop");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (error != null || shop == null) {
    return (
      <div className="p-8 text-center text-sm">
        {error ?? "Không tìm thấy shop."}{" "}
        <Link href="/shops" className="underline">
          ← Quay lại danh sách shop
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <Link href="/shops" className="text-sm text-zinc-500 underline">
        ← Tất cả shops
      </Link>
      <div className="mt-4 flex items-center gap-4">
        {shop.logo != null && shop.logo !== "" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shop.logo} alt="" className="h-14 w-14 rounded-full object-cover" />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-100 text-lg dark:bg-zinc-900">
            S
          </div>
        )}
        <div>
          <h1 className="text-xl font-semibold">{shop.name}</h1>
          <p className="text-sm text-zinc-500">/{shop.slug}</p>
        </div>
      </div>
      {shop.description != null && (
        <p className="mt-3 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">{shop.description}</p>
      )}

      <h2 className="mt-8 text-lg font-medium">Sản phẩm của shop</h2>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((p) => (
          <Link
            key={p.id}
            href={`/products/${p.id}`}
            className="rounded-xl border border-zinc-200 bg-white p-3 hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950"
          >
            {p.images != null && p.images.length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.images[0]!.imageUrl} alt={p.name} className="h-36 w-full rounded-lg object-cover" />
            ) : (
              <div className="flex h-36 w-full items-center justify-center rounded-lg bg-zinc-100 text-xs text-zinc-400 dark:bg-zinc-900">
                Không có ảnh
              </div>
            )}
            <p className="mt-2 line-clamp-2 text-sm font-medium">{p.name}</p>
            <p className="mt-1 text-sm font-semibold text-rose-600">{fmtPrice(p.price)}</p>
          </Link>
        ))}
      </div>
      {products.length === 0 && (
        <p className="mt-4 text-center text-sm text-zinc-500">Shop chưa có sản phẩm active nào.</p>
      )}
    </div>
  );
}
