"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { adminDashboardApi, type AdminDashboardStats } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

function fmtPrice(price: string): string {
  const n = Number(price);
  if (Number.isNaN(n)) return price;
  return n.toLocaleString("vi-VN") + " ₫";
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("vi-VN");
  } catch {
    return iso;
  }
}

function KpiCard(props: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
      <p className="text-xs text-zinc-500">{props.label}</p>
      <p className="mt-1 text-lg font-semibold">{props.value}</p>
      {props.sub != null && <p className="text-xs text-zinc-400">{props.sub}</p>}
    </div>
  );
}

function StatusGrid(props: { byStatus: Record<string, number> }) {
  const order = ["PREPARING", "PACKED", "SHIPPING", "ARRIVED", "DELIVERED", "CANCELLED"] as const;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {order.map((k) => (
        <div key={k} className="rounded-lg border border-zinc-200 bg-white p-3 text-center dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-[11px] font-medium text-zinc-500">{k}</p>
          <p className="mt-1 text-lg font-bold">{props.byStatus[k] ?? 0}</p>
        </div>
      ))}
    </div>
  );
}

export default function AdminDashboardPage() {
  const { user, loading } = useAuth();
  const [data, setData] = useState<AdminDashboardStats | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "blocked" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setState("loading");
    setError(null);
    try {
      const res = await adminDashboardApi.stats();
      setData(res);
      setState("ready");
    } catch (err) {
      const message = err != null && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Lỗi tải dữ liệu";
      setError(message);
      setState("error");
    }
  };

  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "ADMIN") {
      setState("blocked"); // eslint-disable-line react-hooks/set-state-in-effect
      return;
    }
    void fetchData();
  }, [loading, user]);  

  if (loading || state === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải dashboard...</div>;
  }

  if (state === "blocked") {
    return (
      <div className="p-8 text-center text-sm">
        Chỉ <span className="font-medium">ADMIN</span> mới xem trang này.{" "}
        <Link href="/login" className="underline">Đăng nhập</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Dashboard — Admin</h1>
      <p className="mt-1 text-sm text-zinc-500">Tổng quan hệ thống + đơn hàng</p>

      {state === "error" && error != null && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-600 dark:border-rose-900 dark:bg-rose-950">
          {error}
          <button type="button" onClick={() => void fetchData()} className="ml-3 underline">Thử lại</button>
        </div>
      )}

      {data != null && (
        <>
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Tổng người dùng" value={String(data.counts.users)} />
            <KpiCard label="Số SELLER" value={String(data.counts.sellers)} />
            <KpiCard label="Tổng shops" value={String(data.counts.shops)} />
            <KpiCard label="Tổng sản phẩm" value={String(data.counts.products)} />
            <KpiCard label="Tổng đơn hàng" value={String(data.counts.orders)} />
            <KpiCard label="Tổng tồn kho" value={String(data.counts.totalInventory)} />
          </section>

          <section className="mt-6">
            <h2 className="text-sm font-semibold">Đơn hàng theo trạng thái</h2>
            <div className="mt-2"><StatusGrid byStatus={data.byStatus} /></div>
          </section>

          <section className="mt-6">
            <h2 className="text-sm font-semibold">Đơn hàng mới nhất</h2>
            <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                  <tr><th className="px-4 py-2">Mã đơn</th><th className="px-4 py-2">Shop</th><th className="px-4 py-2">Trạng thái</th><th className="px-4 py-2">Tổng</th><th className="px-4 py-2">Ngày</th></tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((o) => (
                    <tr key={o.id} className="border-t border-zinc-100 dark:border-zinc-800">
                      <td className="px-4 py-2">{o.orderCode}</td>
                      <td className="px-4 py-2">{o.shopName ?? "—"}</td>
                      <td className="px-4 py-2">{o.status}</td>
                      <td className="px-4 py-2 font-medium">{fmtPrice(o.totalAmount)}</td>
                      <td className="px-4 py-2">{fmtDate(o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="mt-6 flex gap-3">
            <Link href="/admin/finance" className="text-sm underline">Tài chính</Link>
            <Link href="/admin/orders" className="text-sm underline">Đơn hàng</Link>
          </div>
        </>
      )}
    </div>
  );
}
