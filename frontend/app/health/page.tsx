"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  uptime: number;
}

type HealthState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; data: HealthResponse }
  | { kind: "error"; message: string };

async function loadHealth(): Promise<HealthState> {
  try {
    const res = await fetch(`${API_URL}/health`);
    if (!res.ok) {
      return { kind: "error", message: `HTTP ${res.status}` };
    }
    const data: HealthResponse = await res.json();
    return { kind: "ok", data };
  } catch (e) {
    return {
      kind: "error",
      message: e instanceof Error ? e.message : "Không kết nối được backend",
    };
  }
}

export default function HealthPage() {
  const [state, setState] = useState<HealthState>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    loadHealth().then((result) => {
      if (active) setState(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const refetch = async () => {
    setState({ kind: "loading" });
    setState(await loadHealth());
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 p-8 dark:bg-black">
      <main className="w-full max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          NowMall — Health Check
        </h1>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          Frontend :3000 → Backend :3001/health
        </p>

        <div className="mt-6 space-y-4">
          <div className="rounded-lg bg-zinc-100 p-4 font-mono text-sm dark:bg-zinc-900">
            <div className="text-zinc-500">GET {API_URL}/health</div>
          </div>

          {state.kind === "loading" && (
            <div className="text-zinc-600 dark:text-zinc-400">Đang kiểm tra...</div>
          )}

          {state.kind === "ok" && (
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  Backend kết nối thành công
                </span>
              </div>
              <div className="text-zinc-700 dark:text-zinc-300">
                Service: <strong>{state.data.service}</strong>
              </div>
              <div className="text-zinc-700 dark:text-zinc-300">
                Status: <strong>{state.data.status}</strong>
              </div>
              <div className="text-zinc-700 dark:text-zinc-300">
                Timestamp: <strong>{state.data.timestamp}</strong>
              </div>
              <div className="text-zinc-700 dark:text-zinc-300">
                Uptime: <strong>{Math.round(state.data.uptime)}s</strong>
              </div>
            </div>
          )}

          {state.kind === "error" && (
            <div className="flex flex-wrap items-center gap-2 text-rose-600 dark:text-rose-400">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500" />
              <span className="font-medium">Không kết nối được backend</span>
              <span className="text-sm text-zinc-500">({state.message})</span>
            </div>
          )}

          <button
            onClick={() => void refetch()}
            disabled={state.kind === "loading"}
            className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {state.kind === "loading" ? "Đang kiểm tra..." : "Kiểm tra lại"}
          </button>
        </div>
      </main>
    </div>
  );
}
