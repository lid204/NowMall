"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "../lib/auth-context";

/**
 * Client-side role gate. Backend is the real authority (RBAC guards);
 * this only avoids flashing protected UI to the wrong role.
 */
export function RequireRole({ role, children }: { role: "SELLER" | "ADMIN"; children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const allowed = user != null && (user.role === role || (role === "ADMIN" && user.role === "ADMIN"));

  useEffect(() => {
    if (loading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    if (user.role !== role) {
      router.replace("/");
    }
  }, [loading, user, role, router]);

  if (loading || !allowed) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-zinc-500">
        Đang tải...
      </div>
    );
  }
  return <>{children}</>;
}
