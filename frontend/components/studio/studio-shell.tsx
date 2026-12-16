"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Livestream, type Product, type ProductDiscountInput } from "../../lib/api";
import { errMsg, fmtPrice } from "../../lib/format";
import { Alert, Button, Card, Input, useToast } from "../ui";
import { DiscountEditor, ProductPrice, hasActiveDiscount } from "../product-pricing";
import { threadComments, useSellerStudio } from "../../hooks/use-seller-studio";
import { IngestPanel } from "../ingest-panel";
import { LivestreamPlayer, type PlayerStatus } from "../livestream-player";
import { ObsStatusBadge } from "./obs-status-badge";

type Props = {
  livestream: Livestream;
  products: Product[];
  onAttach: (productId: string) => Promise<void>;
  onEnd: () => Promise<void>;
  /**
   * Called on every pin-search keystroke. When provided, the caller owns
   * server-side search (debounced) and `products` is already filtered — the
   * local name filter is skipped so server results are never re-filtered away.
   */
  onQueryChange?: (query: string) => void;
  /**
   * Whether this actor may pin/unpin. ADMIN monitoring a SHOP stream is
   * read-only (the realtime ownership gate rejects admin pins there), so the
   * callers pass canPin=false instead of showing buttons that always fail.
   */
  canPin?: boolean;
  /** Set when the product catalog failed to load — shown instead of a false "no products" message. */
  productsError?: string | null;
  /** Retry handler for a failed catalog load. */
  onRetryProducts?: () => void;
  /** Notifies the page when a realtime status event changes the stream state. */
  onStreamStatusChange?: (status: "LIVE" | "ENDED") => void;
  /** Applies a per-product discount from the studio. Returns the updated product when available. */
  onUpdateDiscount?: (productId: string, input: ProductDiscountInput) => Promise<Product | null>;
  /** Removes a per-product discount from the studio. Returns the updated product when available. */
  onClearDiscount?: (productId: string) => Promise<Product | null>;
  canDiscount?: boolean;
};

export function StudioShell({
  livestream,
  products,
  onAttach,
  onEnd,
  onQueryChange,
  canPin = true,
  productsError = null,
  onRetryProducts,
  onStreamStatusChange,
  onUpdateDiscount,
  onClearDiscount,
  canDiscount = true,
}: Props) {
  const { push } = useToast();
  const studio = useSellerStudio(livestream.id);
  const streamStatus = studio.status ?? livestream.status;
  const reportedStatusRef = useRef<"LIVE" | "ENDED" | null>(null);
  useEffect(() => {
    if (studio.status == null || reportedStatusRef.current === studio.status) return;
    reportedStatusRef.current = studio.status;
    onStreamStatusChange?.(studio.status);
  }, [onStreamStatusChange, studio.status]);
  const threaded = useMemo(() => threadComments(studio.comments), [studio.comments]);
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>("not-configured");
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [attachQuery, setAttachQuery] = useState("");
  const [discountTarget, setDiscountTarget] = useState<Product | null>(null);
  const [pricingOverrides, setPricingOverrides] = useState<Record<string, Product>>({});

  const pinnedIds = studio.pinnedProductIds;
  const pinnedId = studio.pinnedProductId;
  const [unpinBusyId, setUnpinBusyId] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  const doUnpin = useCallback(
    async (productId?: string) => {
      setUnpinBusyId(productId ?? "__all__");
      try {
        studio.unpinProduct(productId);
        push("success", productId != null ? "Đã bỏ ghim sản phẩm." : "Đã bỏ ghim tất cả sản phẩm.");
      } catch (err: unknown) {
        push("error", errMsg(err, "Bỏ ghim sản phẩm thất bại."));
      } finally {
        setUnpinBusyId(null);
      }
    },
    [push, studio],
  );

  const sendReply = useCallback(
    (parentId: string) => {
      const content = draft.trim();
      if (content === "") return;
      studio.sendReply(livestream.id, content, parentId);
      setDraft("");
      setReplyTo(null);
    },
    [draft, livestream.id, studio],
  );

  const doPin = useCallback(
    async (product: Product) => {
      setPinBusy(true);
      try {
        await onAttach(product.id);
        studio.pinProduct(product.id);
        push("success", `Đã ghim “${product.name}”.`);
      } catch (err: unknown) {
        push("error", errMsg(err, "Ghim sản phẩm thất bại."));
      } finally {
        setPinBusy(false);
      }
    },
    [onAttach, push, studio],
  );

  const withPricing = useCallback(
    (product: Product): Product => ({
      ...product,
      ...(pricingOverrides[product.id] ?? {}),
      ...(studio.productPricing[product.id] ?? {}),
    }),
    [pricingOverrides, studio.productPricing],
  );

  const saveStudioDiscount = useCallback(
    async (input: ProductDiscountInput) => {
      if (discountTarget == null || onUpdateDiscount == null) return;
      try {
        const updated = await onUpdateDiscount(discountTarget.id, input);
        if (updated != null) setPricingOverrides((previous) => ({ ...previous, [updated.id]: updated }));
        push("success", `Đã cập nhật giảm giá cho “${discountTarget.name}”.`);
        setDiscountTarget(null);
      } catch (err: unknown) {
        push("error", errMsg(err, "Cập nhật giảm giá thất bại."));
        throw err;
      }
    },
    [discountTarget, onUpdateDiscount, push],
  );

  const clearStudioDiscount = useCallback(async () => {
    if (discountTarget == null || onClearDiscount == null) return;
    try {
      const updated = await onClearDiscount(discountTarget.id);
      if (updated != null) setPricingOverrides((previous) => ({ ...previous, [updated.id]: updated }));
      push("success", `Đã gỡ giảm giá khỏi “${discountTarget.name}”.`);
      setDiscountTarget(null);
    } catch (err: unknown) {
      push("error", errMsg(err, "Gỡ giảm giá thất bại."));
      throw err;
    }
  }, [discountTarget, onClearDiscount, push]);

  const handleEnd = useCallback(async () => {
    if (ending) return;
    setEnding(true);
    try {
      await onEnd();
    } catch (err: unknown) {
      push("error", errMsg(err, "Kết thúc livestream thất bại."));
      setEnding(false);
    }
  }, [ending, onEnd, push]);

  // No hard cap: the admin picker pages through the catalog (load-more), so
  // every loaded product must stay searchable here. Seller studio only loads
  // its own shop's first page anyway.
  // With onQueryChange the caller searches server-side (case-insensitive via
  // MySQL collation), so the local filter must not run — it would drop
  // diacritic/case variants the server matched.
  const filteredProducts = useMemo(() => {
    if (onQueryChange != null) return products;
    const q = attachQuery.trim().toLowerCase();
    if (q === "") return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [onQueryChange, attachQuery, products]);

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
              {livestream.title}
            </p>
            <p className="text-xs text-zinc-500">
              {livestream.type === "SUPER" ? "Super Live" : `Shop ${livestream.shop?.name ?? ""}`} · {streamStatus}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ObsStatusBadge livestreamStatus={streamStatus} playerStatus={playerStatus} />
            {streamStatus === "LIVE" && (
              <Button variant="danger" size="sm" loading={ending} onClick={() => void handleEnd()}>
                Kết thúc
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4 p-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <LivestreamPlayer
              livestreamId={livestream.id}
              status={streamStatus}
              onStatusChange={setPlayerStatus}
            />
            <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
              <span>
                👁 <span aria-live="polite">{studio.viewerCount ?? "—"}</span> người xem
              </span>
              <span>
                ❤ <span aria-live="polite">{studio.likeCount ?? "—"}</span> lượt thích
              </span>
              <span className={`ml-auto text-xs ${studio.connected ? "text-emerald-600" : "text-zinc-500"}`}>
                {studio.connected ? "● Realtime đã kết nối" : "○ Đang kết nối realtime…"}
              </span>
            </div>
            {studio.error != null && <Alert tone="error">{studio.error}</Alert>}
            <IngestPanel livestreamId={livestream.id} livestreamStatus={streamStatus} />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Ghim sản phẩm</h3>
            </div>
            {!canPin ? (
              <p className="rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500 dark:border-zinc-700">
                Chế độ chỉ xem — SELLER của livestream này mới ghim được sản phẩm.
              </p>
            ) : (
              <>
                <Input
                  value={attachQuery}
                  onChange={(e) => {
                    const query = e.target.value;
                    setAttachQuery(query);
                    onQueryChange?.(query);
                  }}
                  placeholder="Tìm sản phẩm…"
                  aria-label="Tìm sản phẩm để ghim"
                />

                <section className="space-y-2" aria-labelledby="pinned-product-heading">
                  <h4
                    id="pinned-product-heading"
                    className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-300"
                  >
                    Sản phẩm đang ghim trên Live
                  </h4>
                  {pinnedIds.length > 0 ? (
                    <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                      {pinnedIds.map((pid) => {
                        const rawPinnedProduct = studio.pinnedProducts[pid] ?? products.find((p) => p.id === pid) ?? null;
                        const pinnedProduct = rawPinnedProduct != null ? withPricing(rawPinnedProduct) : null;
                        const pinnedProductImage =
                          pinnedProduct?.images?.find((image) => image.isPrimary)?.imageUrl ??
                          pinnedProduct?.images?.[0]?.imageUrl ??
                          null;
                        return (
                          <li
                            key={pid}
                            className="flex flex-wrap items-center gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 dark:border-amber-900 dark:bg-amber-950/40"
                          >
                            {pinnedProductImage != null ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={pinnedProductImage}
                                alt={pinnedProduct?.name ?? pid}
                                className="h-12 w-12 shrink-0 rounded-md object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-amber-100 text-sm dark:bg-amber-900">
                                📦
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {pinnedProduct?.name ?? `Sản phẩm #${pid.slice(-8)}`}
                              </p>
                              {pinnedProduct != null && (
                                <ProductPrice product={pinnedProduct} size="sm" />
                              )}
                            </div>
                            {canDiscount && pinnedProduct != null && onUpdateDiscount != null && onClearDiscount != null && (
                              <Button variant="outline" size="sm" onClick={() => setDiscountTarget(pinnedProduct)}>
                                Giảm giá
                              </Button>
                            )}
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => void doUnpin(pid)}
                              disabled={unpinBusyId != null}
                              loading={unpinBusyId === pid}
                            >
                              Bỏ ghim
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : pinnedId != null ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-2.5 py-2 dark:bg-amber-950/40">
                      <p className="min-w-0 truncate text-xs text-amber-800 dark:text-amber-200">
                        Sản phẩm #{pinnedId.slice(-8)}
                      </p>
                      <Button variant="danger" size="sm" onClick={() => void doUnpin(pinnedId)} disabled={unpinBusyId != null}>
                        Bỏ ghim
                      </Button>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-zinc-300 p-2.5 text-xs text-zinc-500 dark:border-zinc-700">
                      Chưa có sản phẩm nào được ghim.
                    </p>
                  )}
                </section>

                {productsError != null ? (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/40">
                    <p className="text-xs text-rose-700 dark:text-rose-300">{productsError}</p>
                    {onRetryProducts != null && (
                      <Button variant="outline" size="sm" className="mt-2" onClick={onRetryProducts}>
                        Thử lại
                      </Button>
                    )}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500 dark:border-zinc-700">
                    Không có sản phẩm phù hợp.
                  </p>
                ) : (
                  <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {filteredProducts.map((p) => {
                      const pricedProduct = withPricing(p);
                      const isPinned = pinnedIds.includes(p.id);
                      return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => void doPin(p)}
                          disabled={pinBusy || p.status !== "ACTIVE" || isPinned}
                          aria-pressed={isPinned}
                          className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-70 ${
                            isPinned
                              ? "border-emerald-400 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/30"
                              : "border-zinc-200 hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-zinc-800 dark:text-zinc-200">{p.name}</span>
                            <span className="block font-semibold text-rose-600">{fmtPrice(pricedProduct.finalPrice)}</span>
                            {hasActiveDiscount(pricedProduct) && <span className="text-[10px] text-zinc-400 line-through">{fmtPrice(pricedProduct.price)}</span>}
                          </span>
                          <span
                            className={`inline-flex h-7 shrink-0 items-center rounded-md px-2.5 font-semibold text-white ${
                              isPinned
                                ? "bg-emerald-600"
                                : "bg-zinc-900 hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
                            }`}
                          >
                            {isPinned ? "Đang ghim" : "Ghim"}
                          </span>
                        </button>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
            <Link
              href={`/livestreams/${livestream.id}`}
              className="inline-flex text-xs text-zinc-500 underline hover:text-zinc-900"
            >
              Mở phòng khách
            </Link>
          </div>
        </div>

        <div className="border-t border-zinc-100 p-4 dark:border-zinc-800">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Bình luận realtime ({studio.comments.length})
            </h3>
            <Link href={`/livestreams/${livestream.id}`} className="text-xs text-zinc-500 underline hover:text-zinc-900">
              Xem phòng khách hàng
            </Link>
          </div>
          {threaded.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500 dark:border-zinc-700">
              Chưa có bình luận. Khách hàng sẽ xuất hiện ở đây ngay khi gửi.
            </p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {threaded.map((c) => (
                <li key={c.id} className="rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{c.author}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(replyTo === c.id ? null : c.id);
                        setDraft("");
                      }}
                      className="text-[11px] text-zinc-500 underline hover:text-zinc-900"
                    >
                      {replyTo === c.id ? "Hủy" : "Trả lời"}
                    </button>
                  </div>
                  <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{c.content}</p>
                  {replyTo === c.id && (
                    <div className="mt-2 flex flex-col gap-1.5 sm:flex-row">
                      <Input
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder={`Trả lời ${c.author}…`}
                        maxLength={500}
                        aria-label={`Trả lời bình luận của ${c.author}`}
                        className="flex-1"
                      />
                      <Button size="sm" onClick={() => sendReply(c.id)} disabled={draft.trim() === ""}>
                        Gửi
                      </Button>
                    </div>
                  )}
                  {c.replies.length > 0 && (
                    <ul className="mt-2 space-y-1 border-l-2 border-zinc-100 pl-3 dark:border-zinc-800">
                      {c.replies.map((r) => (
                        <li key={r.id}>
                          <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">{r.author}</p>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400">{r.content}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {discountTarget != null && onUpdateDiscount != null && onClearDiscount != null && (
        <DiscountEditor
          key={discountTarget.id}
          title={`Giảm giá nhanh “${discountTarget.name}”`}
          description={<ProductPrice product={withPricing(discountTarget)} size="sm" showEndsAt />}
          initial={withPricing(discountTarget)}
          onClose={() => setDiscountTarget(null)}
          onSubmit={saveStudioDiscount}
          onClear={clearStudioDiscount}
        />
      )}
    </div>
  );
}
