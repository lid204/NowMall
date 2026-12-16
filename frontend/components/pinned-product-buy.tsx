"use client";

// Phase 12 — pinned-product buy card. Lets the viewer of an active livestream
/* eslint-disable react-hooks/set-state-in-effect */
// (SELLER Live or ADMIN Super Live) act on the currently pinned product
// without leaving the room unnecessarily. The product payload comes from the
// public GET /products/:id endpoint (price/stock/status are authoritative).
// Buying reuses the existing Cart API (no livestream-specific cart) and the
// existing VNPAY checkout flow. Guests are prompted to log in.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { cartApi, type Product } from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { errMsg } from "../lib/format";
import { ProductPrice } from "./product-pricing";
import { Alert, Badge, Button, LinkButton } from "./ui";

type PinnedBuyTone = "default" | "empty" | "ended";

export function PinnedProductBuy({
  livestreamId,
  pinnedProduct,
  tone = "default",
  className,
}: {
  /** Livestream the viewer can return to after cart operations */
  livestreamId: string;
  /** Product resolved from live.pinnedProductId via catalogApi.productById */
  pinnedProduct: Product | null;
  /** Controls the outer card chrome */
  tone?: PinnedBuyTone;
  className?: string;
}) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  // Reset quantity and feedback when the pinned product changes (socket pin/unpin).
  useEffect(() => {
    setQty(1);
    setFeedback(null);
  }, [pinnedProduct?.id]);

  if (pinnedProduct == null) {
    return (
      <div
        className={
          `rounded-xl border bg-white p-4 dark:bg-zinc-950 ${tone === "ended" ? "border-zinc-200 dark:border-zinc-800 opacity-60" : "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30"} ${className ?? ""}`
        }
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
          📌 Sản phẩm đang ghim
        </p>
        <p className="mt-2 text-sm text-zinc-500">Đang tải sản phẩm đang ghim. Vui lòng chờ giây lát.</p>
      </div>
    );
  }

  const img = pinnedProduct.images?.[0]?.imageUrl ?? null;
  const stock =
    pinnedProduct.inventory != null
      ? Math.max(0, pinnedProduct.inventory.quantity - pinnedProduct.inventory.reservedQuantity)
      : 0;
  const isInactive = pinnedProduct.status !== "ACTIVE";
  const soldOut = stock <= 0;
  const maxQty = Math.max(1, stock);
  const reason =
    isInactive
      ? "Sản phẩm tạm ẩn — không thể thêm vào giỏ."
      : soldOut
        ? "Sản phẩm tạm hết hàng."
        : null;

  const add = async () => {
    if (user == null) {
      router.replace("/login");
      return;
    }
    if (user.role !== "USER") return;
    if (reason != null) return;
    const n = Number.isInteger(qty) && qty >= 1 ? Math.min(qty, maxQty) : 1;
    setAdding(true);
    setFeedback(null);
    try {
      await cartApi.add({ productId: pinnedProduct.id, quantity: n });
      setFeedback({ kind: "success", text: "Đã thêm vào giỏ hàng." });
    } catch (err: unknown) {
      setFeedback({ kind: "error", text: errMsg(err, "Thêm vào giỏ thất bại") });
    } finally {
      setAdding(false);
    }
  };

  const outer =
    tone === "ended"
      ? "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50"
      : tone === "empty"
        ? "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
        : "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30";

  return (
    <div className={`rounded-xl border p-4 ${outer} ${className ?? ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
        📌 Sản phẩm đang ghim
      </p>

      <div className="mt-3 flex gap-3">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-900">
          {img != null ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt={pinnedProduct.name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-400">Không có ảnh</div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {pinnedProduct.name}
          </p>
          <ProductPrice product={pinnedProduct} size="sm" className="mt-1" showEndsAt />
          <div className="mt-1 flex flex-wrap gap-2">
            {isInactive ? (
              <Badge tone="neutral">Tạm ẩn</Badge>
            ) : soldOut ? (
              <Badge tone="error">Hết hàng</Badge>
            ) : (
              <Badge tone="success">Còn {stock}</Badge>
            )}
          </div>
          {reason != null && <p className="mt-1 text-xs text-zinc-500">{reason}</p>}
        </div>
      </div>

      {!authLoading && user != null && user.role !== "USER" ? (
        <div className="mt-3 rounded-lg border border-zinc-200 bg-white/70 p-3 text-sm dark:border-zinc-800 dark:bg-zinc-950/70">
          <p className="text-zinc-600 dark:text-zinc-400">
            Mua hàng chỉ dành cho tài khoản người mua.
          </p>
          <LinkButton
            href={user.role === "SELLER" ? "/seller/dashboard" : "/admin/dashboard"}
            variant="outline"
            size="sm"
            className="mt-2 w-full"
          >
            {user.role === "SELLER" ? "Vào khu vực bán hàng" : "Vào khu vực quản trị"}
          </LinkButton>
        </div>
      ) : (
        <>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Giảm số lượng"
            disabled={qty <= 1 || isInactive || soldOut}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            className="h-8 w-8 rounded-lg border border-zinc-300 text-sm disabled:opacity-40 dark:border-zinc-700"
          >
            −
          </button>
          <input
            type="number"
            min={1}
            max={maxQty}
            value={qty}
            aria-label="Số lượng"
            disabled={isInactive || soldOut}
            onChange={(e) => {
              const v = Number(e.target.value);
              setQty(Number.isNaN(v) ? 1 : Math.min(Math.max(1, v), maxQty));
            }}
            className="h-8 w-16 rounded-lg border border-zinc-300 bg-white text-center text-sm dark:border-zinc-700 dark:bg-zinc-950"
          />
          <button
            type="button"
            aria-label="Tăng số lượng"
            disabled={qty >= maxQty || isInactive || soldOut}
            onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
            className="h-8 w-8 rounded-lg border border-zinc-300 text-sm disabled:opacity-40 dark:border-zinc-700"
          >
            +
          </button>
        </div>

        <Button
          size="sm"
          loading={adding}
          disabled={isInactive || soldOut}
          onClick={() => void add()}
        >
          {soldOut ? "Tạm hết hàng" : isInactive ? "Không thể mua" : "Thêm vào giỏ"}
        </Button>

        <LinkButton href={`/products/${pinnedProduct.id}`} variant="outline" size="sm">
          Xem chi tiết
        </LinkButton>

        {feedback?.kind === "success" && (
          <LinkButton href="/cart" variant="outline" size="sm">
            Xem giỏ hàng
          </LinkButton>
        )}
      </div>

      {!authLoading && user == null && (
        <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => router.replace("/login")}>
          Đăng nhập để mua
        </Button>
      )}

      {feedback != null && (
        <div className="mt-3">
          <Alert tone={feedback.kind === "success" ? "success" : "error"}>{feedback.text}</Alert>
        </div>
      )}
        </>
      )}

      <p className="mt-2 text-[11px] text-zinc-500">
        Thanh toán online qua VNPAY Sandbox ở bước thanh toán.{" "}
        <LinkButton
          href={`/livestreams/${livestreamId}`}
          variant="ghost"
          size="sm"
          className="px-1 py-0 text-[11px]"
        >
          Quay về livestream →
        </LinkButton>
      </p>
    </div>
  );
}
