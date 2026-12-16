"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cartApi, catalogApi, type Product } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import { errMsg } from "../../../lib/format";
import { Alert, Badge, Button, Card, ErrorState, Input, LinkButton, LoadingState, PageHeader, Skeleton } from "../../../components/ui";
import { ProductPrice } from "../../../components/product-pricing";

export default function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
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
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Không tìm thấy sản phẩm"));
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
    if (user.role !== "USER") return;
    setAdding(true);
    setAddMsg(null);
    try {
      await cartApi.add({ productId: id, quantity });
      setAddMsg("Đã thêm vào giỏ hàng.");
    } catch (err: unknown) {
      setAddMsg(errMsg(err, "Thêm vào giỏ thất bại"));
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải sản phẩm..." />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-80 w-full" />
          <div className="space-y-3">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-10 w-40" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error != null || product == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error ?? "Không tìm thấy sản phẩm."} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center">
          <Link href="/products" className="text-sm text-zinc-500 underline hover:text-zinc-900">
            ← Quay lại danh sách sản phẩm
          </Link>
        </div>
      </div>
    );
  }

  const images = product.images ?? [];
  const stock =
    product.inventory != null ? product.inventory.quantity - product.inventory.reservedQuantity : 0;
  const maxQty = Math.max(stock, 1);

  return (
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <PageHeader back={{ href: "/products", label: "Danh sách sản phẩm" }} title={product.name} />

      <div className="grid gap-8 md:grid-cols-[1.05fr_0.95fr]">
        {/* Gallery */}
        <div>
          {images.length > 0 ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={images[activeImage]?.imageUrl ?? images[0]!.imageUrl}
                alt={product.name}
                className="h-[22rem] w-full rounded-[1.75rem] border border-zinc-200/70 bg-zinc-50 object-cover shadow-sm sm:h-[34rem] dark:border-zinc-800 dark:bg-zinc-900"
              />
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {images.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImage(i)}
                    aria-label={`Ảnh ${i + 1}`}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      i === activeImage
                        ? "border-zinc-900 dark:border-zinc-100"
                        : "border-transparent hover:border-zinc-400"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.imageUrl} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="flex h-72 w-full items-center justify-center rounded-xl bg-zinc-100 text-sm text-zinc-400 sm:h-96 dark:bg-zinc-900">
              Không có ảnh
            </div>
          )}
        </div>

        {/* Info + purchase */}
        <div className="space-y-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {product.category != null && <Badge tone="info">{product.category.name}</Badge>}
              {stock > 0 ? (
                <Badge tone="success">Còn {stock}</Badge>
              ) : (
                <Badge tone="error">Hết hàng</Badge>
              )}
            </div>
            <ProductPrice product={product} size="lg" className="mt-3" showEndsAt />
          </div>

          <div className="space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
            <p>
              Shop:{" "}
              {product.shop != null ? (
                <Link href={`/shops/${product.shop.id}`} className="font-medium text-zinc-900 underline hover:text-rose-600 dark:text-zinc-100">
                  {product.shop.name}
                </Link>
              ) : (
                "—"
              )}
            </p>
            <p>Danh mục: {product.category?.name ?? "—"}</p>
          </div>

          <Card className="p-4">
            {authLoading ? (
              <p className="text-sm text-zinc-500">Đang kiểm tra quyền mua hàng...</p>
            ) : user != null && user.role !== "USER" ? (
              <div className="space-y-2">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {user.role === "SELLER" ? "Tài khoản người bán" : "Tài khoản quản trị"}
                </h2>
                <p className="text-sm text-zinc-500">
                  Giỏ hàng và thanh toán chỉ dành cho tài khoản người mua. Sản phẩm này vẫn có thể xem công khai.
                </p>
                <LinkButton
                  href={user.role === "SELLER" ? "/seller/dashboard" : "/admin/dashboard"}
                  variant="outline"
                  className="w-full"
                >
                  {user.role === "SELLER" ? "Vào khu vực bán hàng" : "Vào khu vực quản trị"}
                </LinkButton>
              </div>
            ) : (
              <>
            <label htmlFor="qty" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Số lượng
            </label>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                aria-label="Giảm số lượng"
                className="h-9 w-9 rounded-lg border border-zinc-300 text-lg hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                −
              </button>
              <Input
                id="qty"
                type="number"
                min={1}
                max={maxQty}
                value={quantity}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setQuantity(Number.isNaN(v) ? 1 : Math.min(Math.max(1, v), maxQty));
                }}
                className="w-20 text-center"
              />
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                disabled={quantity >= maxQty}
                aria-label="Tăng số lượng"
                className="h-9 w-9 rounded-lg border border-zinc-300 text-lg hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                +
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                loading={adding}
                disabled={stock <= 0}
                onClick={() => void addToCart()}
                size="lg"
                className="flex-1"
              >
                {stock > 0 ? "Thêm vào giỏ" : "Tạm hết hàng"}
              </Button>
              <LinkButton href="/cart" variant="outline" size="lg">
                Xem giỏ hàng
              </LinkButton>
            </div>

            {user == null && (
              <Button variant="ghost" className="mt-2 w-full" onClick={() => router.replace("/login")}>
                Đăng nhập để mua
              </Button>
            )}

            {addMsg != null && (
              <div className="mt-3">
                <Alert tone={addMsg === "Đã thêm vào giỏ hàng." ? "success" : "error"}>{addMsg}</Alert>
              </div>
            )}

            <p className="mt-3 text-xs text-zinc-500">
              Thanh toán online qua VNPAY tại bước thanh toán. Không áp dụng COD.
            </p>
              </>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Mô tả sản phẩm</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-zinc-700 dark:text-zinc-300">
              {product.description ?? "Không có mô tả."}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
