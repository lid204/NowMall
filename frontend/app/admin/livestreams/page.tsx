"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import Link from "next/link";
import { livestreamsApi, type Livestream } from "../../../lib/api";
import { errMsg, fmtDateTime, statusLabel, LIVESTREAM_STATUS_LABELS } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Skeleton,
  Textarea,
  useToast,
} from "../../../components/ui";

function liveTone(s: string): "neutral" | "success" | "warning" {
  if (s === "LIVE") return "success";
  if (s === "SCHEDULED") return "warning";
  return "neutral";
}

export default function AdminLivestreamsPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<Livestream[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = async () => {
    const list = await livestreamsApi.list({ type: "SUPER" });
    setRows(list);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void livestreamsApi
      .list({ type: "SUPER" })
      .then((list) => {
        if (cancelled) return;
        setRows(list);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải danh sách Super Live"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      await livestreamsApi.adminCreateSuper({
        title: title.trim(),
        description: description.trim() || undefined,
        scheduledAt: scheduledAt || undefined,
      });
      push("success", "Đã tạo Super Live");
      setTitle("");
      setDescription("");
      setScheduledAt("");
      await load();
    } catch (err: unknown) {
      const m = errMsg(err, "Tạo Super Live thất bại");
      setError(m);
      push("error", m);
    } finally {
      setBusy(false);
    }
  };

  const transition = async (id: string, action: "start" | "end") => {
    setActingId(id);
    setError(null);
    try {
      if (action === "start") {
        await livestreamsApi.adminStart(id);
        push("success", "Đã bắt đầu Super Live");
      } else {
        await livestreamsApi.adminEnd(id);
        push("success", "Đã kết thúc Super Live");
      }
      await load();
    } catch (err: unknown) {
      const m = errMsg(err, action === "start" ? "Bắt đầu thất bại" : "Kết thúc thất bại");
      setError(m);
      push("error", m);
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <PageHeader title="Super Live" description="Livestream toàn sàn do admin tạo, bắt đầu và kết thúc." />

      <Card className="p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tạo Super Live mới</h2>
        <form onSubmit={(e) => void create(e)} className="mt-4 space-y-3">
          <Input
            label="Tiêu đề *"
            placeholder="Tiêu đề Super Live (1–200 ký tự)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
          />
          <Textarea
            label="Mô tả"
            placeholder="Mô tả (tùy chọn)"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Input
            label="Thời gian lên lịch"
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            hint="Để trống nếu tạo ngay"
          />
          <Button type="submit" loading={busy}>
            Tạo Super Live
          </Button>
        </form>
      </Card>

      {error != null && (
        <Alert tone="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <>
          <LoadingState label="Đang tải Super Live..." />
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        </>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Chưa có Super Live nào"
          description="Tạo Super Live đầu tiên bằng biểu mẫu phía trên để phát livestream toàn sàn."
          icon="🎬"
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li key={s.id} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-zinc-900 dark:text-zinc-100">{s.title}</p>
                  {s.description != null && s.description !== "" && (
                    <p className="mt-0.5 text-xs text-zinc-500">{s.description}</p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <Badge tone={liveTone(s.status)}>{statusLabel(LIVESTREAM_STATUS_LABELS, s.status)}</Badge>
                    <span>Tạo {fmtDateTime(s.createdAt)}</span>
                    {s.scheduledAt != null && <span>Lên lịch {fmtDateTime(s.scheduledAt)}</span>}
                    {s.startedAt != null && <span>Bắt đầu {fmtDateTime(s.startedAt)}</span>}
                    {s.endedAt != null && <span>Kết thúc {fmtDateTime(s.endedAt)}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {s.status === "SCHEDULED" && (
                    <Button size="sm" variant="success" loading={actingId === s.id} onClick={() => void transition(s.id, "start")}>
                      Bắt đầu
                    </Button>
                  )}
                  {s.status === "LIVE" && (
                    <>
                      <Link
                        href={`/livestreams/${s.id}`}
                        className="inline-flex h-8 items-center rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300"
                      >
                        Vào phòng
                      </Link>
                      <Button size="sm" variant="danger" loading={actingId === s.id} onClick={() => void transition(s.id, "end")}>
                        Kết thúc
                      </Button>
                    </>
                  )}
                  {s.status === "ENDED" && (
                    <Link
                      href={`/livestreams/${s.id}`}
                      className="inline-flex h-8 items-center rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300"
                    >
                      Xem lại
                    </Link>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {error != null && rows.length > 0 && !loading && <ErrorState message={error} onRetry={() => void load()} />}
    </div>
  );
}
