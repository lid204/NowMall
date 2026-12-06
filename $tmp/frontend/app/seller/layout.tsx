"use client";

// Seller workspace layout: role gate + grouped sidebar shell (AppShell).
// Route pages only render page content; navigation lives in the shell.

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth-context";
import { AppShell } from "../../components/app-shell";
import { LoadingState } from "../../components/ui";

export default function SellerLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    if (user.role !== "SELLER") {
      router.replace(user.role === "ADMIN" ? "/admin/dashboard" : "/");
    }
  }, [user, loading, router]);

  if (loading || user == null || user.role !== "SELLER") {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <LoadingState label="Đang kiểm tra quyền truy cập..." />
      </div>
    );
  }

  return (
    <AppShell role="SELLER" title="Khu vực bán hàng">
      {children}
    </AppShell>
  );
}
