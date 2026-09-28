"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import Link from "next/link";
import { useEffect, useState } from "react";
import { livestreamsApi, sellerApi, type Livestream, type Shop } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

export default function SellerLivestreamsPage() {
  const { user, loading } = useAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [rows, setRows] = useState<Livestream[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "no-shop" | "blocked">("loading");
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (s: Shop) => {
    const list = await livestreamsApi.list({ shopId: s.id });
    setRows(list);
  };

  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "SELLER") {
      setState("blocked");
      return;
    }
    sellerApi
      .getMyShop()
      .then((s) => {
        setShop(s);
        return load(s);
      })
      .then(() => setState("ready"))
      .catch((err: { statusCode?: number; message?: string }) => {
        if (err?.statusCode === 404) setState("no-shop");
        else {
          setError(err?.message ?? "Lỗi tải livestream");
          setState("ready");
        }
      });
  }, [loading, user]);

  if (loading || state === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  }
  if (state === "blocked") {
    return (
      <div className="p-8 text-center text-sm">
        Chỉ <span className="font-medium">SELLER</span> mới xem trang này.{" "}
        <Link href="/login" className="underline">
          Đăng nhập
        </Link>
      </div>
    );
  }
  if (state === "no-shop" || shop == null) {
    return (
      <div className="p-8 text-center text-sm">
        Bạn chưa có Shop.{" "}
        <Link href="/seller/shop" className="underline">
          Tạo shop trước
        </Link>{" "}
        để mở livestream.
      </div>
    );
  }

  const reload = () => {
    load(shop).catch((err: unknown) => setError(errMsg(err, "Lỗi tải livestream")));
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shop == null || title.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      await livestreamsApi.sellerCreate(shop.id, {
        title: title.trim(),
        description: description.trim() || undefined,
      });
      setTitle("");
      setDescription("");
      reload();
    } catch (err) {
      setError(errMsg(err, "Tạo livestream thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const transition = async (id: string, action: "start" | "end") => {
    if (shop == null) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "start") await livestreamsApi.sellerStart(shop.id, id);
      else await livestreamsApi.sellerEnd(shop.id, id);
      reload();
    } catch (err) {
      setError(errMsg(err, action === "start" ? "Bắt đầu thất bại" : "Kết thúc thất bại"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        Livestreams của shop
      </h1>

      <form onSubmit={(e) => void create(e)} className="mt-6 space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tiêu đề livestream (1–200 ký tự)"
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
          Tạo livestream
        </button>
      </form>

      {error != null && <p className="mt-3 text-sm text-red-600">{error}</p>}

      <ul className="mt-6 space-y-3">
        {rows.length === 0 && <p className="text-sm text-zinc-500">Chưa có livestream nào.</p>}
        {rows.map((s) => (
          <li key={s.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium">{s.title}</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {s.status} · {s.type} · tạo {new Date(s.createdAt).toLocaleString("vi-VN")}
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
