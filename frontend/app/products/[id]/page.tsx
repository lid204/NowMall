"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { catalogApi, type Product } from "../../../lib/api";

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

export default function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void catalogApi
      .productById(id)
      .then((p) => {
        if (!cancelled) {
          setProduct(p);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Không tìm thấy sản phẩm");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  if (error != null || product == null) {
    return (
      <div className="p-8 text-center text-sm">
        {error ?? "Không tìm thấy sản phẩm."}{" "}
        <Link href="/products" className="underline">
          ← Quay lại danh sách
        </Link>
      </div>
    );
  }

  const images = product.images ?? [];
  const stock =
    product.inventory != null ? product.inventory.quantity - product.inventory.reservedQuantity : 0;

  return (
    <div className="mx-auto max-w-5xl p-6">
      <Link href="/products" className="text-sm text-zinc-500 underline">
        ← Danh sách sản phẩm
      </Link>
      <div className="mt-4 grid gap-8 md:grid-cols-2">
        <div>
          {images.length > 0 ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={images[activeImage]?.imageUrl ?? images[0]!.imageUrl}
                alt={product.name}
                className="h-80 w-full rounded-xl border border-zinc-200 object-cover dark:border-zinc-800"
              />
              <div className="mt-3 flex gap-2">
                {images.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImage(i)}
                    className={`h-14 w-14 overflow-hidden rounded border ${
                      i === activeImage ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-300 dark:border-zinc-700"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.imageUrl} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="flex h-80 w-full items-center justify-center rounded-xl bg-zinc-100 text-sm text-zinc-400 dark:bg-zinc-900">
              Không có ảnh
            </div>
          )}
        </div>
        <div>
          <h1 className="text-2xl font-semibold">{product.name}</h1>
          <p className="mt-2 text-2xl font-bold text-rose-600">{fmtPrice(product.price)}</p>
          <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
            Danh mục:{" "}
            {product.category != null ? (
              <span className="font-medium">{product.category.name}</span>
            ) : (
              "—"
            )}
          </p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Shop:{" "}
            {product.shop != null ? (
              <Link href={`/shops/${product.shop.id}`} className="font-medium underline">
                {product.shop.name}
              </Link>
            ) : (
              "—"
            )}
          </p>
          <p className="mt-3 text-sm">
            {stock > 0 ? (
              <span className="text-emerald-600">Còn {stock} sản phẩm</span>
            ) : (
              <span className="text-rose-600">Hết hàng</span>
            )}
          </p>
          <p className="mt-4 whitespace-pre-line text-sm leading-6 text-zinc-700 dark:text-zinc-300">
            {product.description ?? "Không có mô tả."}
          </p>
          {/* Cart/Buy/Checkout sẽ có ở Phase 4 — cố tình không hiển thị. */}
        </div>
      </div>
    </div>
  );
}
