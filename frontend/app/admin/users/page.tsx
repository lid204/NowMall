"use client";

/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from "react";
import { adminDashboardApi, type AdminDashboardStats } from "../../../lib/api";
import { errMsg } from "../../../lib/format";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Skeleton,
  StatCard,
} from "../../../components/ui";

// There is no users-list API in lib/api.ts and no confirmed admin users
// endpoint. Route exists for navigation but honestly reports the gap.
export default function AdminUsersPage() {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void adminDashboardApi
      .stats()
      .then((res) => {
        if (cancelled) return;
        setStats(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không thể tải thống kê người dùng"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Người dùng"
        description="Tổng quan tài khoản người dùng và seller trên sàn."
      />

      {(loading || error != null || stats != null) && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {loading && !stats && !error ? (
            <>
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </>
          ) : (
            stats != null && (
              <>
                <StatCard label="Tổng người dùng" value={stats.counts.users.toLocaleString("vi-VN")} sub="Dữ liệu thực từ API" accent="info" />
                <StatCard label="Tài khoản seller" value={stats.counts.sellers.toLocaleString("vi-VN")} sub="Dữ liệu thực từ API" />
                <StatCard label="Cửa hàng" value={stats.counts.shops.toLocaleString("vi-VN")} />
                <StatCard label="Sản phẩm" value={stats.counts.products.toLocaleString("vi-VN")} />
              </>
            )
          )}
        </section>
      )}

      {loading && stats == null && error == null && <LoadingState label="Đang tải thống kê..." />}

      {error != null && stats == null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      <EmptyState
        title="Danh sách người dùng sẽ khả dụng khi API quản lý người dùng được cung cấp"
        description="Hiện tại chưa có endpoint admin liệt kê/quản lý người dùng. Các số liệu tổng hợp phía trên lấy từ dữ liệu thực của API thống kê hệ thống."
        icon="👥"
      />
    </div>
  );
}
