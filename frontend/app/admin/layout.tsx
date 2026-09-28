"use client";

// Admin workspace layout: role gate + grouped sidebar shell (AppShell).

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth-context";
import { AppShell } from "../../components/app-shell";
import { LoadingState } from "../../components/ui";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    if (user.role !== "ADMIN") {
      router.replace(user.role === "SELLER" ? "/seller/dashboard" : "/");
    }
  }, [user, loading, router]);

  if (loading || user == null || user.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <LoadingState label="Đang kiểm tra quyền truy cập..." />
      </div>
    );
  }

  return (
    <AppShell role="ADMIN" title="Khu vực quản trị">
      {children}
    </AppShell>
  );
}
