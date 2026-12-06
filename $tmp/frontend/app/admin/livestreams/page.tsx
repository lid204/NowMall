"use client";

// Admin livestream management (Phase 11 Super Live + Phase 13 studio).
// Two tabs in one page — no new menu entry:
//   * "Super Live"   — platform-wide streams this admin creates/starts/ends.
//   * "Livestream của seller" — read-only view of every SHOP livestream,
//     with force-end for a stream stuck LIVE. Moderation of a seller stream
//     (comments, pin) still goes through the realtime ownership gate, so the
//     admin studio link is for monitoring + emergency stop.
//
// Role and SUPER-only scope are resolved server-side from the JWT
// (@Roles('ADMIN') + requireSuperLivestream), never from anything the client sends.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  adminLivestreamsApi,
  livestreamReportsApi,
  livestreamsApi,
  type Livestream,
  type LivestreamReport,
} from "../../../lib/api";
import { errMsg, fmtDateTime, LIVESTREAM_STATUS_LABELS, statusLabel } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Skeleton,
  Tabs,
  Textarea,
  useToast,
} from "../../../components/ui";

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

type TabKey = "super" | "sellers" | "reports";

const REPORT_REASON_LABELS: Record<string, string> = {
  ADULT_OFFENSIVE: "Nội dung 18+ / Phản cảm",
  HATE_EXTREMISM: "Ngôn từ thù ghét / Cực đoan",
  SCAM_PROHIBITED: "Lừa đảo / Hàng cấm",
  OTHER: "Khác",
};

export default function AdminSuperLivestreamsPage() {
  const { push } = useToast();
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("super");

  const [rows, setRows] = useState<Livestream[] | null>(null);
  const [sellerRows, setSellerRows] = useState<Livestream[] | null>(null);
  const [reports, setReports] = useState<LivestreamReport[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingSellers, setLoadingSellers] = useState(false);
  const [loadingReports, setLoadingReports] = useState(false);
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
      setRows(await livestreamsApi.list({ type: "SUPER" }));
      setError(null);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được danh sách Super Live."));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSellerLives = useCallback(async () => {
    setLoadingSellers(true);
    try {
      setSellerRows(await adminLivestreamsApi.list());
      setError(null);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được livestream của seller."));
      setSellerRows([]);
    } finally {
      setLoadingSellers(false);
    }
  }, []);

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    try {
      setReports(await livestreamReportsApi.adminList("PENDING"));
      setError(null);
    } catch (err: unknown) {
      setError(errMsg(err, "Không tải được báo cáo vi phạm."));
      setReports([]);
    } finally {
      setLoadingReports(false);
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

  // Seller tab data is fetched when the tab is opened (from the tab handler),
  // not from an effect — the initial render only loads Super Live.

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim() === "") {
      push("error", "Vui lòng nhập tiêu đề Super Live.");
      return;
    }
    setCreating(true);
    try {
      await livestreamsApi.adminCreateSuper({
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      });
      push("success", "Đã tạo Super Live.");
      setTitle("");
      setDescription("");
      setScheduledAt("");
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Tạo Super Live thất bại."));
    } finally {
      setCreating(false);
    }
  };

  const start = async (id: string) => {
    setBusyId(id);
    try {
      await livestreamsApi.adminStart(id);
      push("success", "Đã bắt đầu Super Live.");
      router.push(`/admin/livestreams/${id}/studio`);
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Bắt đầu thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  const end = async (id: string) => {
    setBusyId(id);
    try {
      await livestreamsApi.adminEnd(id);
      push("success", "Đã kết thúc Super Live.");
      setConfirmEnd(null);
      await load();
    } catch (err: unknown) {
      push("error", errMsg(err, "Kết thúc thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  const forceEnd = async (id: string) => {
    setBusyId(id);
    try {
      await adminLivestreamsApi.forceEnd(id);
      push("success", "Đã dừng livestream của seller.");
      setConfirmEnd(null);
      await loadSellerLives();
    } catch (err: unknown) {
      push("error", errMsg(err, "Dừng livestream của seller thất bại."));
    } finally {
      setBusyId(null);
    }
  };

  const resolveReport = async (id: string, action: "FORCE_END" | "DISMISS") => {
    setBusyId(id);
    try {
      const result = await livestreamReportsApi.resolve(id, action);
      push("success", action === "FORCE_END" ? "Đã dừng livestream khẩn cấp." : "Đã bỏ qua báo cáo.");
      setReports((current) => current?.filter((row) => row.id !== result.id) ?? []);
      if (action === "FORCE_END") {
        setRows((current) => current?.map((row) => row.id === result.livestreamId ? { ...row, status: "ENDED" } : row) ?? []);
        setSellerRows((current) => current?.map((row) => row.id === result.livestreamId ? { ...row, status: "ENDED" } : row) ?? []);
      }
    } catch (err: unknown) {
      push("error", errMsg(err, "Không thể xử lý báo cáo."));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Super Live"
          description="Livestream toàn sàn: tạo, điều khiển và theo dõi trực tiếp."
        />
        <LoadingState label="Đang tải Super Live..." />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  const filtered = (rows ?? []).filter((s) => filter === "all" || s.status === filter);
  const filteredSellers = (sellerRows ?? []).filter((s) => filter === "all" || s.status === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Super Live"
        description="Livestream toàn sàn do quản trị viên tạo, bắt đầu và kết thúc. Theo dõi được cả livestream của từng seller."
      />

      {error != null && <ErrorState message={error} onRetry={() => void load()} />}

      <Tabs
        items={[
          { key: "super", label: "Super Live" },
          { key: "sellers", label: "Livestream của seller" },
          { key: "reports", label: `Báo cáo vi phạm${reports != null && reports.length > 0 ? ` (${reports.length})` : ""}` },
        ]}
        active={tab}
        onChange={(k) => {
          const next = k as TabKey;
          setTab(next);
          if (next === "sellers" && sellerRows == null) void loadSellerLives();
          if (next === "reports" && reports == null) void loadReports();
        }}
      />

      {tab === "super" ? (
        <>
          {/* ── Create form ────────────────────────────────────────────── */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tạo Super Live mới</h2>
            <form onSubmit={(e) => void create(e)} className="mt-3 space-y-3">
              <Input
                label="Tiêu đề *"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tiêu đề Super Live (1–200 ký tự)"
                maxLength={200}
                required
              />
              <Textarea
                label="Mô tả"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả (tùy chọn)"
                rows={2}
                maxLength={2000}
              />
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[200px] flex-1">
                  <Input
                    label="Lên lịch phát (tùy chọn)"
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    hint="Để trống nếu tạo và phát ngay"
                  />
                </div>
                <Button type="submit" loading={creating}>
                  Tạo Super Live
                </Button>
              </div>
            </form>
          </Card>

          <Tabs
            items={ORDER.map((k) => ({ key: k, label: LABELS[k] }))}
            active={filter}
            onChange={(k) => setFilter(k as FilterKey)}
          />

          {filtered.length === 0 ? (
            <EmptyState
              title={
                filter === "all" ? "Chưa có Super Live nào" : `Không có Super Live ${LABELS[filter].toLowerCase()}`
              }
              description="Tạo Super Live để chạy chương trình bán hàng toàn sàn (ví dụ 12.12)."
              icon="🎬"
            />
          ) : (
            <ul className="space-y-3">
              {filtered.map((s) => (
                <li key={s.id}>
                  <Card className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-zinc-900 dark:text-zinc-100">{s.title}</p>
                          <Badge tone="info">Super Live · Toàn sàn</Badge>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          Tạo {fmtDateTime(s.createdAt)}
                          {s.scheduledAt != null && <> · Lịch: {fmtDateTime(s.scheduledAt)}</>}
                          {s.startedAt != null && <> · Bắt đầu: {fmtDateTime(s.startedAt)}</>}
                          {s.endedAt != null && <> · Kết thúc: {fmtDateTime(s.endedAt)}</>}
                        </p>
                        {s.description != null && s.description !== "" && (
                          <p className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-400">
                            {s.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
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
                            href={`/admin/livestreams/${s.id}/studio`}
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
        </>
      ) : tab === "sellers" ? (
        <>
          <Alert tone="info">
            Quản trị viên theo dõi và dừng khẩn cấp livestream của seller. Việc ghim sản phẩm và trả lời bình luận
            vẫn do seller thực hiện trong phòng điều khiển của shop.
          </Alert>

          <Tabs
            items={ORDER.map((k) => ({ key: k, label: LABELS[k] }))}
            active={filter}
            onChange={(k) => setFilter(k as FilterKey)}
          />

          {loadingSellers ? (
            <LoadingState label="Đang tải livestream của seller..." />
          ) : filteredSellers.length === 0 ? (
            <EmptyState
              title={
                filter === "all"
                  ? "Chưa có livestream nào từ seller"
                  : `Không có livestream ${LABELS[filter].toLowerCase()}`
              }
              description="Các buổi phát của từng shop sẽ hiển thị ở đây ngay khi seller bắt đầu."
              icon="🏪"
            />
          ) : (
            <ul className="space-y-3">
              {filteredSellers.map((s) => (
                <li key={s.id}>
                  <Card className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-zinc-900 dark:text-zinc-100">{s.title}</p>
                          <Badge tone="neutral">{s.shop?.name ?? "Shop"}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          Tạo {fmtDateTime(s.createdAt)}
                          {s.startedAt != null && <> · Bắt đầu: {fmtDateTime(s.startedAt)}</>}
                          {s.endedAt != null && <> · Kết thúc: {fmtDateTime(s.endedAt)}</>}
                        </p>
                      </div>
                      <Badge tone={STATUS_TONE[s.status] ?? "neutral"}>
                        {statusLabel(LIVESTREAM_STATUS_LABELS, s.status)}
                      </Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                      {s.status === "LIVE" && (
                        <>
                          <Link
                            href={`/livestreams/${s.id}`}
                            className="inline-flex h-8 items-center justify-center rounded-lg border border-zinc-300 px-3 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                          >
                            Xem phòng
                          </Link>
                          <Button
                            variant="danger"
                            size="sm"
                            loading={busyId === s.id}
                            onClick={() => setConfirmEnd(s)}
                          >
                            Dừng khẩn cấp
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
        </>
      ) : (
        <>
          <Alert tone="warning">
            Hàng đợi chỉ hiển thị báo cáo đang chờ xử lý. “Dừng Live khẩn cấp” kết thúc phiên phát ngay và đánh dấu báo cáo đã giải quyết.
          </Alert>
          {loadingReports ? (
            <LoadingState label="Đang tải báo cáo vi phạm..." />
          ) : (reports ?? []).length === 0 ? (
            <EmptyState title="Không có báo cáo đang chờ" description="Các báo cáo mới từ người xem sẽ xuất hiện tại đây." icon="✓" />
          ) : (
            <ul className="space-y-3">
              {(reports ?? []).map((report) => (
                <li key={report.id}>
                  <Card className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium text-zinc-900 dark:text-zinc-100">{report.livestream?.title ?? report.livestreamId}</p>
                          <Badge tone={report.livestream?.status === "LIVE" ? "error" : "neutral"}>{report.livestream?.status ?? "—"}</Badge>
                          {report.livestream?.shop != null && <Badge tone="neutral">{report.livestream.shop.name}</Badge>}
                        </div>
                        <p className="mt-2 text-sm font-medium text-red-700 dark:text-red-300">{REPORT_REASON_LABELS[report.reason] ?? report.reason}</p>
                        {report.description != null && report.description !== "" && <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700 dark:text-zinc-300">{report.description}</p>}
                        <p className="mt-2 text-xs text-zinc-500">Người báo cáo: {report.reporter?.email ?? report.reporterId} · {fmtDateTime(report.createdAt)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                      <Link href={`/livestreams/${report.livestreamId}`} className="inline-flex h-8 items-center justify-center rounded-lg border border-zinc-300 px-3 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">Xem phòng</Link>
                      {report.livestream?.status === "LIVE" ? (
                        <Button variant="danger" size="sm" loading={busyId === report.id} disabled={busyId != null} onClick={() => void resolveReport(report.id, "FORCE_END")}>Dừng Live khẩn cấp</Button>
                      ) : report.livestream?.status === "ENDED" ? (
                        <Button variant="outline" size="sm" loading={busyId === report.id} disabled={busyId != null} onClick={() => void resolveReport(report.id, "FORCE_END")}>Đánh dấu đã xử lý</Button>
                      ) : null}
                      <Button variant="outline" size="sm" loading={busyId === report.id} disabled={busyId != null} onClick={() => void resolveReport(report.id, "DISMISS")}>Bỏ qua</Button>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmEnd != null}
        danger
        title={tab === "super" ? "Kết thúc Super Live?" : "Dừng livestream của seller?"}
        message={
          confirmEnd != null
            ? tab === "super"
              ? `Phiên “${confirmEnd.title}” sẽ chuyển sang trạng thái Đã kết thúc. Khách hàng sẽ không xem được nữa sau khi thao tác này.`
              : `Phiên “${confirmEnd.title}” của shop ${confirmEnd.shop?.name ?? ""} sẽ bị dừng ngay. Dùng khi seller không thể tự kết thúc.`
            : ""
        }
        confirmLabel={tab === "super" ? "Kết thúc" : "Dừng"}
        loading={busyId != null && confirmEnd != null}
        onConfirm={() => {
          if (confirmEnd == null) return;
          if (tab === "super") void end(confirmEnd.id);
          else void forceEnd(confirmEnd.id);
        }}
        onCancel={() => setConfirmEnd(null)}
      />
    </div>
  );
}
