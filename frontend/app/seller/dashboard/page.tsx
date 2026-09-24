"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import Link from "next/link";
import { useEffect, useState } from "react";
import { sellerAnalyticsApi, type SellerAnalyticsResponse } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

const PERIODS = [
  { key: "today", label: "Hôm nay" },
  { key: "7d", label: "7 ngày" },
  { key: "30d", label: "30 ngày" },
  { key: "custom", label: "Tùy chọn" },
] as const;

type PeriodKey = (typeof PERIODS)[number]["key"];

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
        <div
          key={k}
          className="rounded-lg border border-zinc-200 bg-white p-3 text-center dark:border-zinc-800 dark:bg-zinc-950"
        >
          <p className="text-[11px] font-medium text-zinc-500">{k}</p>
          <p className="mt-1 text-lg font-bold">{props.byStatus[k] ?? 0}</p>
        </div>
      ))}
    </div>
  );
}

export default function SellerDashboardPage() {
  const { user, loading } = useAuth();
  const [period, setPeriod] = useState<PeriodKey>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<SellerAnalyticsResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "blocked" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const fetchData = async (p: PeriodKey) => {
    setState("loading");
    setError(null);
    try {
      const params: Record<string, string> = { period: p };
      if (p === "custom") {
        if (!from || !to) {
          setError("Vui lòng chọn từ ngày và đến ngày");
          setState("error");
          return;
        }
        params.from = from;
        params.to = to;
      }
      const res = await sellerAnalyticsApi.get(params);
      setData(res);
      setState("ready");
    } catch (err) {
      const message =
        err != null && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Lỗi tải dữ liệu";
      setError(message);
      setState("error");
    }
  };

  // Initial + period change fetch
  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "SELLER") {
      setState("blocked");
      return;
    }
    if (period !== "custom") void fetchData(period);
    else if (from && to) void fetchData("custom");
  }, [loading, user, period, from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || state === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải dashboard...</div>;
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

  return (
    <div className="mx-auto max-w-6xl p-6">
      <h1 className="text-xl font-semibold">Dashboard — Seller</h1>
      {data != null && (
        <p className="mt-1 text-sm text-zinc-500">
          Shop: <span className="font-medium text-zinc-900 dark:text-zinc-100">{data.shop.name}</span> · {data.shop.slug}
        </p>
      )}

      {/* Period filter */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPeriod(p.key)}
            className={`rounded-full px-3 py-1 text-xs ${
              period === p.key
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
            }`}
          >
            {p.label}
          </button>
        ))}
        {period === "custom" && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 text-xs dark:border-zinc-700"
            />
            <span className="text-xs text-zinc-400">đến</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-zinc-300 bg-transparent px-2 py-1 text-xs dark:border-zinc-700"
            />
            <button
              type="button"
              onClick={() => void fetchData("custom")}
              className="rounded-full bg-zinc-900 px-4 py-1 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              Áp dụng
            </button>
          </div>
        )}
      </div>

      {state === "error" && error != null && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-600 dark:border-rose-900 dark:bg-rose-950">
          {error}
          <button
            type="button"
            onClick={() => void fetchData(period)}
            className="ml-3 underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {data != null && (
        <>
          {/* KPI cards */}
          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Tổng doanh thu" value={fmtPrice(data.revenue.total)} sub={`${data.period.preset} · chưa tính CANCELLED`} />
            <KpiCard label="Tổng đơn hàng" value={String(data.orders.total)} />
            <KpiCard label="Tổng sản phẩm" value={String(data.products.total)} />
            <KpiCard label="Tổng tồn kho" value={String(data.products.inventory.totalQuantity)} />
          </section>

          {/* Order status */}
          <section className="mt-6">
            <h2 className="text-sm font-semibold">Đơn hàng theo trạng thái</h2>
            <div className="mt-2">
              <StatusGrid byStatus={data.orders.byStatus} />
            </div>
          </section>

          {/* Revenue series */}
          {data.revenue.series != null && data.revenue.series.length > 0 && (
            <section className="mt-6">
              <h2 className="text-sm font-semibold">Doanh thu theo ngày</h2>
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr>
                      <th className="px-4 py-2">Ngày</th>
                      <th className="px-4 py-2">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.revenue.series.map((row) => (
                      <tr key={row.date} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2">{fmtDate(row.date)}</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(row.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Inventory */}
          <section className="mt-6">
            <h2 className="text-sm font-semibold">Tồn kho</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Sắp hết (≤5): <span className="font-semibold text-zinc-900 dark:text-zinc-100">{data.products.inventory.lowStock}</span> sản phẩm
            </p>
            {data.products.inventory.lowStockItems.length > 0 && (
              <ul className="mt-2 space-y-1">
                {data.products.inventory.lowStockItems.map((item) => (
                  <li
                    key={item.productId}
                    className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:border-amber-900 dark:bg-amber-950"
                  >
                    <span>{item.name}</span>
                    <span className="font-semibold text-amber-700 dark:text-amber-300">Còn {item.quantity}</span>
                  </li>
                ))}
              </ul>
            )}
            {data.products.inventory.lowStock === 0 && (
              <p className="mt-2 text-sm text-zinc-400">Không có sản phẩm sắp hết.</p>
            )}
          </section>

          {/* Top products */}
          <section className="mt-6">
            <h2 className="text-sm font-semibold">Top sản phẩm bán chạy</h2>
            {data.topProducts.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-400">Chưa có dữ liệu bán hàng trong khoảng này.</p>
            ) : (
              <div className="mt-2 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900">
                    <tr>
                      <th className="px-4 py-2">#</th>
                      <th className="px-4 py-2">Sản phẩm</th>
                      <th className="px-4 py-2">Đã bán</th>
                      <th className="px-4 py-2">Doanh thu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topProducts.map((p, i) => (
                      <tr key={p.productId} className="border-t border-zinc-100 dark:border-zinc-800">
                        <td className="px-4 py-2">{i + 1}</td>
                        <td className="px-4 py-2">{p.productName}</td>
                        <td className="px-4 py-2">{p.quantitySold}</td>
                        <td className="px-4 py-2 font-medium">{fmtPrice(p.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="mt-6 flex gap-3">
            <Link href="/seller/orders" className="text-sm underline">
              Đơn hàng
            </Link>
            <Link href="/seller/products" className="text-sm underline">
              Sản phẩm
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
