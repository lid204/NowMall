"use client";

// Phase 10 — Seller Live studio.
// Manages the seller's own livestreams: create → schedule → start → moderate
// (pin product, reply to comments) → end. Ownership is resolved server-side
// from the JWT (requireShopByOwnerId); the client never sends sellerId/shopId
// it was not given.
//
// Realtime reuses the Phase 9 /live namespace and its events — no new events.
// Video plays through Phase 13: RTMP ingest → nginx-rtmp → HLS. The IngestPanel
// shows this seller only the OBS settings for their own livestream; the stream
// key never leaves this owner-scoped panel.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  livestreamsApi,
  sellerApi,
  type Livestream,
  type Shop,
} from "../../../lib/api";
import { errMsg, fmtDateTime, LIVESTREAM_STATUS_LABELS, statusLabel } from "../../../lib/format";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, LinkButton, LoadingState, PageHeader, Skeleton, Tabs, Textarea, useToast } from "../../../components/ui";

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
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [rows, setRows] = useState<Livestream[] | null>(null);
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
      router.push(`/seller/livestreams/${id}/studio`);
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
      setConfirmEnd(null);
      await reload();
    } catch (err: unknown) {
      push("error", errMsg(err, "Kết thúc thất bại."));
    } finally {
      setBusyId(null);
    }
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
                      <Link
                        href={`/seller/livestreams/${s.id}/studio`}
                        className="inline-flex h-8 items-center justify-center rounded-lg bg-zinc-900 px-3 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-50 dark:text-zinc-900 dark:hover:bg-zinc-200"
                      >
                        Mở phòng điều khiển
                      </Link>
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