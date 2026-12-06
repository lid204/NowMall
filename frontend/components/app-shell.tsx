"use client";

/* eslint-disable react-hooks/set-state-in-effect */

// Shared SELLER/ADMIN workspace shell: grouped sidebar (desktop) +
// drawer navigation (mobile) + slim top bar with account menu.

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "../lib/auth-context";
import { adminDashboardApi, sellerDashboardApi } from "../lib/api";
import { ADMIN_NAV, SELLER_NAV, type NavGroup } from "./nav-config";
import { NotificationBell } from "./notification-bell";
import { cn, Dropdown, Drawer, MenuItem, Spinner } from "./ui";

type Role = "SELLER" | "ADMIN";
type BadgeCounts = Record<string, number>;

function badgeLabel(count: number): string {
  return count > 99 ? "99+" : String(count);
}

function badgesForRole(role: Role, data: Awaited<ReturnType<typeof sellerDashboardApi.badges> | ReturnType<typeof adminDashboardApi.badges>>): BadgeCounts {
  if (role === "SELLER") {
    const seller = data as Awaited<ReturnType<typeof sellerDashboardApi.badges>>;
    return {
      "/seller/orders": seller.preparingOrders,
      "/seller/returns": seller.pendingReturns,
    };
  }
  const admin = data as Awaited<ReturnType<typeof adminDashboardApi.badges>>;
  return {
    "/admin/returns": admin.openReturns,
    "/admin/withdrawals": admin.pendingWithdrawals,
    "/admin/livestreams": admin.pendingLivestreamReports,
  };
}

function NavList({
  groups,
  onNavigate,
  pathname,
  badges,
}: {
  groups: NavGroup[];
  onNavigate?: () => void;
  pathname: string;
  badges: BadgeCounts;
}) {
  return (
    <nav className="flex flex-col gap-5" aria-label="Điều hướng">
      {groups.map((g, i) => (
        <div key={g.title ?? `group-${i}`}>
          {g.title != null && (
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {g.title}
            </p>
          )}
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const pathOnly = item.href.split("?")[0] ?? item.href;
              const active = pathname === pathOnly || (pathOnly !== "/" && pathname.startsWith(pathOnly));
              const count = badges[pathOnly] ?? 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    aria-label={count > 0 ? `${item.label}, ${count} mục chưa xử lý` : undefined}
                    className={cn(
                      "flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-all duration-200",
                      active
                        ? "bg-zinc-900 font-medium text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 hover:translate-x-0.5 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100",
                    )}
                  >
                    <span className="min-w-0 truncate">{item.label}</span>
                    {count > 0 && (
                      <span
                        aria-hidden="true"
                        className="ml-2 min-w-[20px] shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-center text-[11px] font-bold leading-none text-white shadow-sm"
                      >
                        {badgeLabel(count)}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({
  role,
  title,
  children,
}: {
  role: Role;
  title: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [badges, setBadges] = useState<BadgeCounts>({});
  const groups = role === "SELLER" ? SELLER_NAV : ADMIN_NAV;
  const homeHref = role === "SELLER" ? "/seller/dashboard" : "/admin/dashboard";
  const authenticatedForRole = user != null && user.role === role;

  useEffect(() => {
    if (!authenticatedForRole) {
      setBadges({});
      return undefined;
    }

    let cancelled = false;
    const load = async () => {
      try {
        const data = role === "SELLER"
          ? await sellerDashboardApi.badges()
          : await adminDashboardApi.badges();
        if (!cancelled) setBadges(badgesForRole(role, data));
      } catch {
        if (!cancelled) setBadges({});
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authenticatedForRole, pathname, role]);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:flex">
        <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-4 dark:border-zinc-800">
          <Link href="/" className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            NowMall
          </Link>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
            {role}
          </span>
          <div className="ml-auto">
            <NotificationBell placement="start" />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavList groups={groups} pathname={pathname} badges={badges} />
        </div>
        <div className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {user?.fullName ?? "..."}
          </p>
          <button
            type="button"
            onClick={() => {
              void logout().then(() => router.replace("/"));
            }}
            className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            Đăng xuất
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950 lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Mở menu"
          className="rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm dark:border-zinc-700"
        >
          ☰
        </button>
        <Link href={homeHref} className="font-bold text-zinc-900 dark:text-zinc-50">
          NowMall
        </Link>
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
          {role}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <NotificationBell />
          <Dropdown
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
                aria-label="Menu tài khoản"
              >
                {(user?.fullName ?? "?").slice(0, 1).toUpperCase()}
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem href="/account" onClick={close}>
                  Tài khoản
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    close();
                    void logout().then(() => router.replace("/"));
                  }}
                  danger
                >
                  Đăng xuất
                </MenuItem>
              </>
            )}
          </Dropdown>
        </div>
      </div>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title={title}>
        <NavList
          groups={groups}
          pathname={pathname}
          badges={badges}
          onNavigate={() => setMenuOpen(false)}
        />
        <div className="mt-6 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <p className="truncate px-3 text-sm font-medium">{user?.fullName ?? "..."}</p>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              void logout().then(() => router.replace("/"));
            }}
            className="mt-1 px-3 text-xs text-zinc-500 underline"
          >
            Đăng xuất
          </button>
        </div>
      </Drawer>

      {/* Content */}
      <div className="lg:pl-60">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          {user == null && (
            <div className="mb-4 flex items-center gap-2 text-sm text-zinc-500">
              <Spinner className="h-4 w-4" /> Đang kiểm tra phiên đăng nhập…
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}
