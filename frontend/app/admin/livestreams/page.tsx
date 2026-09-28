"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import Link from "next/link";
import { useEffect, useState } from "react";
import { livestreamsApi, type Livestream } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function AdminLivestreamsPage() {
  const { user, loading } = useAuth();
  const [rows, setRows] = useState<Livestream[]>([]);
  const [pageState, setPageState] = useState<"loading" | "ready" | "blocked">("loading");
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const list = await livestreamsApi.list({ type: "SUPER" });
    setRows(list);
  };

  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "ADMIN") {
      setPageState("blocked");
      return;
    }
    load()
      .then(() => setPageState("ready"))
      .catch((err: unknown) => {
        setError(errMsg(err, "Lỗi tải Super Live"));
        setPageState("ready");
      });
  }, [loading, user]);

  if (loading || pageState === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  }
  if (pageState === "blocked") {
    return (
      <div className="p-8 text-center text-sm">
        Chỉ <span className="font-medium">ADMIN</span> mới xem trang này.{" "}
        <Link href="/login" className="underline">
          Đăng nhập
        </Link>
      </div>
    );
  }

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      await livestreamsApi.adminCreateSuper({
        title: title.trim(),
        description: description.trim() || undefined,
      });
      setTitle("");
      setDescription("");
      await load();
    } catch (err) {
      setError(errMsg(err, "Tạo Super Live thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const transition = async (id: string, action: "start" | "end") => {
    setBusy(true);
    setError(null);
    try {
      if (action === "start") await livestreamsApi.adminStart(id);
      else await livestreamsApi.adminEnd(id);
      await load();
    } catch (err) {
      setError(errMsg(err, action === "start" ? "Bắt đầu thất bại" : "Kết thúc thất bại"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Super Live</h1>
      <p className="mt-1 text-sm text-zinc-500">Livestream toàn sàn do admin quản lý.</p>

      <form onSubmit={(e) => void create(e)} className="mt-6 space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tiêu đề Super Live (1–200 ký tự)"
          maxLength={200}
          required
          className="w-full rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-transparent"
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Mô tả (tùy chọn)"
          rows={2}
          maxLength={2000}
          className="w-full rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-transparent"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          Tạo Super Live
        </button>
      </form>

      {error != null && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <ul className="mt-6 space-y-3">
        {rows.length === 0 && <p className="text-sm text-zinc-500">Chưa có Super Live nào.</p>}
        {rows.map((s) => (
          <li key={s.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium">{s.title}</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {s.status} · tạo {new Date(s.createdAt).toLocaleString("vi-VN")}
                </p>
              </div>
              <div className="flex gap-2">
                {s.status === "SCHEDULED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void transition(s.id, "start")}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Bắt đầu
                  </button>
                )}
                {s.status === "LIVE" && (
                  <>
                    <Link
                      href={`/livestreams/${s.id}`}
                      className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs dark:border-zinc-700"
                    >
                      Vào phòng
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void transition(s.id, "end")}
                      className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                    >
                      Kết thúc
                    </button>
                  </>
                )}
                {s.status === "ENDED" && (
                  <Link
                    href={`/livestreams/${s.id}`}
                    className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs dark:border-zinc-700"
                  >
                    Xem lại
                  </Link>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
