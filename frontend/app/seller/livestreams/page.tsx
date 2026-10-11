"use client";

// Phase 10 — Seller Live studio.
// Manages the seller's own livestreams: create → schedule → start → moderate
// (pin product, reply to comments) → end. Ownership is resolved server-side
// from the JWT (requireShopByOwnerId); the client never sends sellerId/shopId
// it was not given.
//
// Realtime reuses the Phase 9 /live namespace and its events — no new events.
// Video uses the HLS-ready player; without a streaming server (Phase 13) the
// player renders an explicit "chưa sẵn sàng" state instead of faking playback.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  livestreamsApi,
  sellerApi,
  type Livestream,
  type Product,
  type Shop,
} from "../../../lib/api";
import { errMsg, fmtDateTime, fmtPrice, LIVESTREAM_STATUS_LABELS, statusLabel } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LinkButton,
  LoadingState,
  PageHeader,
  Skeleton,
  Tabs,
  Textarea,
  useToast,
} from "../../../components/ui";
import { Reveal } from "../../../components/motion";
import { LivestreamPlayer } from "../../../components/livestream-player";
import { threadComments, useSellerStudio } from "../../../hooks/use-seller-studio";

const STATUS_TONE: Record<string, "neutral" | "success" | "error"> = {
  SCHEDULED: "neutral",
  LIVE: "success",
  ENDED: "neutral",
};

type FilterKey = "all" | "SCHEDULED" | "LIVE" | "ENDED";
const ORDER: FilterKey[] = ["all", "SCHEDULED", "LIVE", "ENDED"];
const LABELS: Record<FilterKey, string> = {
  all: "Tất cả",
  SCHEDULED: "Đã lên lịch",
  LIVE: "Đang phát",
  ENDED: "Đã kết thúc",
};

export default function SellerLivestreamsPage() {
  const { push } = useToast();
  const [shop, setShop] = useState<Shop | null>(null);
  const [rows, setRows] = useState<Livestream[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [noShop, setNoShop] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [creating, setCreating] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [confirmEnd, setConfirmEnd] = useState<Livestream | null>(null);

  // Studio state — the LIVE stream the seller is currently moderating.
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await sellerApi.getMyShop();
      const list = await livestreamsApi.list({ shopId: s.id });
      setShop(s);
      setRows(list);
    } catch (err: unknown) {
      const e = err as { statusCode?: number };
      if (e?.statusCode === 404) {
        setNoShop(true);
      } else {
        setError(errMsg(err, "Không tải được livestream."));
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Shop products — real catalog data, used as the pin tray source.
  useEffect(() => {
    if (shop == null) return undefined;
    let cancelled = false;
    sellerApi
      .listProducts({ limit: 50 })
      .then((r) => {
        if (!cancelled) setProducts(r.data);
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [shop]);

  const studio = useSellerStudio(activeId);
  const threaded = useMemo(() => threadComments(studio.comments), [studio.comments]);

  const activeStream = useMemo(
    () => (rows ?? []).find((s) => s.id === activeId) ?? null,
    [rows, activeId],
  );

  const pinnedId = studio.pinnedProductId;

  const reload = async () => {
    if (shop == null) return;
    setError(null);
    try {
      setRows(await livestreamsApi.list({ shopId: shop.id }));
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được livestream."));
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shop == null) return;
    if (title.trim() === "") {
      push("error", "Vui lòng nhập tiêu đề livestream.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await livestreamsApi.sellerCreate(shop.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      });
      push("success", "Đã tạo livestream.");
      setTitle("");
      setDescription("");
      setScheduledAt("");
      await reload();
    } catch (err: unknown) {
      push("error", errMsg(err, "Tạo livestream thất bại."));
    } finally {
      setCreating(false);
    }
  };

  const start = async (id: string) => {
    if (shop == null) return;
    setBusyId(id);
    try {
      await livestreamsApi.sellerStart(shop.id, id);
      push("success", "Đã bắt đầu phát trực tiếp.");
      setActiveId(id);
      await reload();
    } catch (err: unknown) {
      push("error", errMsg(err, "Bắt đầu thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  const end = async (id: string) => {
    if (shop == null) return;
    setBusyId(id);
    try {
      await livestreamsApi.sellerEnd(shop.id, id);
      push("success", "Đã kết thúc livestream.");
      if (activeId === id) setActiveId(null);
      setConfirmEnd(null);
      await reload();
    } catch (err: unknown) {
      push("error", errMsg(err, "Kết thúc thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  const openStudio = (s: Livestream) => {
    setActiveId(s.id);
    setDraft("");
    setReplyTo(null);
  };

  const sendReply = (parentId: string) => {
    if (activeId == null) return;
    const content = draft.trim();
    if (content === "") return;
    studio.sendReply(activeId, content, parentId);
    setDraft("");
    setReplyTo(null);
  };

  const doPin = async (product: Product) => {
    if (shop == null || activeId == null) return;
    setPinBusy(true);
    try {
      // Attach first (idempotent), then pin via realtime so every viewer updates.
      await livestreamsApi.sellerAttachProduct(shop.id, activeId, product.id);
      studio.pinProduct(product.id);
      push("success", `Đã ghim “${product.name}”.`);
    } catch (err: unknown) {
      push("error", errMsg(err, "Ghim sản phẩm thất bại."));
    } finally {
      setPinBusy(false);
    }
  };

  const doUnpin = () => {
    if (activeId == null) return;
    studio.unpinProduct();
    push("success", "Đã bỏ ghim sản phẩm.");
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Livestream" description="Tạo và điều khiển các buổi phát trực tiếp của shop." />
        <LoadingState label="Đang tải livestream..." />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (noShop) {
    return (
      <div className="space-y-6">
        <PageHeader title="Livestream" description="Tạo và điều khiển các buổi phát trực tiếp của shop." />
        <EmptyState
          title="Bạn chưa có Shop"
          description="Tạo shop trước khi mở livestream cho shop của mình."
          icon="📡"
          action={<LinkButton href="/seller/shop">Tạo shop</LinkButton>}
        />
      </div>
    );
  }

  const filtered = (rows ?? []).filter((s) => filter === "all" || s.status === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Livestream"
        description={`Livestream của shop ${shop?.name ?? ""}. Lên lịch, bắt đầu và kết thúc buổi phát.`}
      />

      {error != null && <ErrorState message={error} onRetry={() => void reload()} />}

      {/* ── Studio (active LIVE stream) ─────────────────────────────── */}
      {activeStream != null && (
        <Reveal variant="up" label="Phòng điều khiển livestream">
          <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                  {activeStream.title}
                </p>
                <p className="text-xs text-zinc-500">
                  Bắt đầu {activeStream.startedAt != null ? fmtDateTime(activeStream.startedAt) : "—"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="success">● Đang phát</Badge>
                <Button variant="danger" size="sm" onClick={() => setConfirmEnd(activeStream)}>
                  Kết thúc
                </Button>
              </div>
            </div>

            <div className="grid gap-4 p-4 lg:grid-cols-3">
              {/* Player + realtime status */}
              <div className="space-y-3 lg:col-span-2">
                <LivestreamPlayer livestreamId={activeStream.id} status={activeStream.status} />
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
              </div>

              {/* Pin tray */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Sản phẩm ghim</h3>
                  {pinnedId != null && (
                    <Button variant="outline" size="sm" onClick={doUnpin} disabled={pinBusy}>
                      Bỏ ghim
                    </Button>
                  )}
                </div>
                {pinnedId != null && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    Đang ghim: {products.find((p) => p.id === pinnedId)?.name ?? pinnedId}
                  </p>
                )}
                {products.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500 dark:border-zinc-700">
                    Shop chưa có sản phẩm để ghim.
                  </p>
                ) : (
                  <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {products.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => void doPin(p)}
                          disabled={pinBusy || p.status !== "ACTIVE"}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-200 px-2.5 py-2 text-left text-xs transition-colors hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
                        >
                          <span className="truncate text-zinc-800 dark:text-zinc-200">{p.name}</span>
                          <span className="shrink-0 font-semibold text-rose-600">{fmtPrice(p.price)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Realtime comments */}
            <div className="border-t border-zinc-100 p-4 dark:border-zinc-800">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Bình luận realtime ({studio.comments.length})
                </h3>
                <Link
                  href={`/livestreams/${activeStream.id}`}
                  className="text-xs text-zinc-500 underline hover:text-zinc-900"
                >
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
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
                              <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                                {r.author}
                              </p>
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
        </Reveal>
      )}

      {/* ── Create form ─────────────────────────────────────────────── */}
      <Card className="p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tạo livestream mới</h2>
        <form onSubmit={(e) => void create(e)} className="mt-3 space-y-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tiêu đề livestream (1–200 ký tự)"
            maxLength={200}
            aria-label="Tiêu đề livestream"
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder:text-zinc-500"
          />
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mô tả (tùy chọn)" rows={2} />
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Lên lịch phát (tùy chọn)
              </span>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </label>
            <Button type="submit" loading={creating}>
              Tạo livestream
            </Button>
          </div>
        </form>
      </Card>

      {/* ── Filter ──────────────────────────────────────────────────── */}
      <Tabs
        items={ORDER.map((k) => ({ key: k, label: LABELS[k] }))}
        active={filter}
        onChange={(k) => setFilter(k as FilterKey)}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={filter === "all" ? "Chưa có livestream nào" : `Không có livestream ${LABELS[filter].toLowerCase()}`}
          description="Tạo livestream mới để giới thiệu sản phẩm trực tiếp cho khách hàng."
          icon="📡"
        />
      ) : (
        <ul className="space-y-3">
          {filtered.map((s) => (
            <li key={s.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">{s.title}</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      Tạo {fmtDateTime(s.createdAt)}
                      {s.scheduledAt != null && <> · Lịch: {fmtDateTime(s.scheduledAt)}</>}
                    </p>
                    {s.description != null && s.description !== "" && (
                      <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">{s.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {s.status === "LIVE" && <Badge tone="success">● Đang phát</Badge>}
                    <Badge tone={STATUS_TONE[s.status] ?? "neutral"}>
                      {statusLabel(LIVESTREAM_STATUS_LABELS, s.status)}
                    </Badge>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                  {s.status === "SCHEDULED" && (
                    <Button
                      variant="success"
                      size="sm"
                      loading={busyId === s.id}
                      onClick={() => void start(s.id)}
                    >
                      Bắt đầu phát
                    </Button>
                  )}
                  {s.status === "LIVE" && (
                    <>
                      <Button size="sm" onClick={() => openStudio(s)}>
                        Mở phòng điều khiển
                      </Button>
                      <Link
                        href={`/livestreams/${s.id}`}
                        className="inline-flex h-8 items-center justify-center rounded-lg border border-zinc-300 px-3 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                      >
                        Vào phòng
                      </Link>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={busyId === s.id}
                        onClick={() => setConfirmEnd(s)}
                      >
                        Kết thúc
                      </Button>
                    </>
                  )}
                  {s.status === "ENDED" && (
                    <Link
                      href={`/livestreams/${s.id}`}
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-zinc-300 px-3 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                    >
                      Xem lại
                    </Link>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={confirmEnd != null}
        danger
        title="Kết thúc livestream?"
        message={
          confirmEnd != null
            ? `Phiên “${confirmEnd.title}” sẽ chuyển sang trạng thái Đã kết thúc. Khách hàng không thể xem tiếp sau khi thao tác này.`
            : ""
        }
        confirmLabel="Kết thúc"
        loading={busyId != null && confirmEnd != null}
        onConfirm={() => {
          if (confirmEnd != null) void end(confirmEnd.id);
        }}
        onCancel={() => setConfirmEnd(null)}
      />
    </div>
  );
}