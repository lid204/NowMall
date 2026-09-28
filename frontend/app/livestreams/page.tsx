"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { livestreamsApi, type Livestream } from "../../lib/api";

export default function LivestreamsPage() {
  const [rows, setRows] = useState<Livestream[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    livestreamsApi
      .list({ status: "LIVE" })
      .then((r) => {
        setRows(r);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(
          err != null && typeof err === "object" && "message" in err
            ? String((err as { message: unknown }).message)
            : "Lỗi tải livestream",
        );
        setLoading(false);
      });
  }, []);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Livestream đang phát</h1>
      {loading && <p className="mt-4 text-sm text-zinc-500">Đang tải…</p>}
      {error != null && <p className="mt-4 text-sm text-red-600">{error}</p>}
      {!loading && error == null && rows.length === 0 && (
        <p className="mt-4 text-sm text-zinc-500">Hiện chưa có livestream nào đang phát.</p>
      )}
      <ul className="mt-6 grid gap-4 md:grid-cols-2">
        {rows.map((s) => (
          <li key={s.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            <a href={`/livestreams/${s.id}`} className="font-medium hover:underline">
              {s.title}
            </a>
            <p className="mt-1 text-sm text-zinc-500">
              {s.type} · {s.status} {s.shop != null ? `· ${s.shop.name}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
