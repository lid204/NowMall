"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cartApi, catalogApi, type Product } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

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
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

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

  const addToCart = async () => {
    if (user == null) {
      router.replace("/login");
      return;
    }
    setAdding(true);
    setAddMsg(null);
    try {
      await cartApi.add({ productId: id, quantity: 1 });
      setAddMsg("Đã thêm vào giỏ hàng.");
    } catch (err) {
      setAddMsg(err != null && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Thêm vào giỏ thất bại");
    } finally {
      setAdding(false);
    }
  };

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
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={adding || stock <= 0}
              onClick={() => void addToCart()}
              className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {adding ? "Đang thêm..." : "Thêm vào giỏ"}
            </button>
            {!authLoading && user == null && (
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="rounded-full border px-5 py-2 text-sm"
              >
                Đăng nhập để mua
              </button>
            )}
            <Link href="/cart" className="text-sm underline text-zinc-500">
              Xem giỏ hàng
            </Link>
          </div>
          {addMsg != null && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{addMsg}</p>}
        </div>
      </div>
    </div>
  );
}
