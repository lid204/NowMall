"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth-context";
import { cn, Dropdown, MenuItem } from "./ui";

/**
 * Global navbar. Business navigation only:
 * - Guests/USER: search + Sản phẩm + Livestream + giỏ hàng + avatar menu.
 * - SELLER/ADMIN: compact bar (the workspace shell owns sidebar navigation).
 * Route groups /seller and /admin render their own top bar inside AppShell,
 * so this component hides there to avoid duplicate headers.
 */
export function SiteNav() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const inWorkspace = pathname.startsWith("/seller") || pathname.startsWith("/admin");
  const isHome = pathname === "/";

  useEffect(() => {
    if (inWorkspace || !isHome) return undefined;
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [inWorkspace, isHome]);

  if (inWorkspace) return null;

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    router.push(q ? `/products?search=${encodeURIComponent(q)}` : "/products");
  };

  const linkClass = (active: boolean) =>
    cn(
      "rounded-lg px-3 py-2 text-sm transition-colors",
      active
        ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100",
    );

  // On homepage: transparent over hero before scroll, solid after scroll.
  const headerTone = isHome
    ? scrolled
      ? "border-zinc-200 bg-white/90 backdrop-blur-md shadow-sm dark:border-zinc-800 dark:bg-black/60"
      : "border-transparent bg-transparent dark:border-transparent dark:bg-transparent"
    : "border-zinc-200 bg-white/85 backdrop-blur-md dark:border-zinc-800 dark:bg-black/70";

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-colors duration-300",
        headerTone,
      )}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2.5 sm:px-6">
        <Link
          href="/"
          className="mr-1 shrink-0 text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50"
          aria-label="NowMall — trang chủ"
        >
          NowMall
        </Link>

        {/* Search (desktop inline, mobile full-width) */}
        <form onSubmit={onSearch} className="order-3 w-full sm:order-none sm:w-auto sm:flex-1 sm:max-w-md">
          <label htmlFor="nav-search" className="sr-only">
            Tìm kiếm sản phẩm
          </label>
          <div className="relative">
            <input
              id="nav-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm sản phẩm trên NowMall..."
              className="h-9 w-full rounded-full border border-zinc-300 bg-zinc-50 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-950"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            >
              🔍
            </span>
          </div>
        </form>

        <nav className="flex items-center gap-1" aria-label="Điều hướng chính">
          <Link href="/products" className={linkClass(pathname.startsWith("/products"))}>
            Sản phẩm
          </Link>
          <Link href="/livestreams" className={linkClass(pathname.startsWith("/livestreams"))}>
            Livestream
          </Link>
          {!loading && user != null && (
            <Link
              href="/cart"
              className={cn(linkClass(pathname.startsWith("/cart")), "hidden sm:inline-flex")}
              aria-label="Giỏ hàng"
            >
              🛒 Giỏ hàng
            </Link>
          )}
          {!loading && user?.role === "SELLER" && (
            <Link
              href="/seller/dashboard"
              className="hidden rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 sm:inline-flex dark:bg-zinc-100 dark:text-zinc-900"
            >
              Quản lý shop
            </Link>
          )}
          {!loading && user?.role === "ADMIN" && (
            <Link
              href="/admin/dashboard"
              className="hidden rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 sm:inline-flex dark:bg-zinc-100 dark:text-zinc-900"
            >
              Quản trị
            </Link>
          )}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {loading ? (
            <span
              className="h-8 w-8 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800"
              aria-hidden="true"
            />
          ) : user == null ? (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
              >
                Đăng ký
              </Link>
            </>
          ) : (
            <Dropdown
              trigger={({ open, toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-label="Menu tài khoản"
                  className="flex items-center gap-2 rounded-full border border-zinc-300 py-1 pl-1 pr-3 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                    {(user.fullName || user.email).slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-32 truncate sm:inline">{user.fullName}</span>
                  <span aria-hidden="true" className={cn("text-xs transition-transform", open && "rotate-180")}>
                    ▾
                  </span>
                </button>
              )}
            >
              {(close) => (
                <>
                  <div className="border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
                    <p className="truncate text-sm font-medium">{user.fullName}</p>
                    <p className="truncate text-xs text-zinc-500">{user.email}</p>
                  </div>
                  <MenuItem href="/account" onClick={close}>
                    Tài khoản
                  </MenuItem>
                  <MenuItem href="/orders" onClick={close}>
                    Đơn hàng
                  </MenuItem>
                  <MenuItem href="/reviews/me" onClick={close}>
                    Đánh giá của tôi
                  </MenuItem>
                  <MenuItem href="/returns/me" onClick={close}>
                    Trả hàng
                  </MenuItem>
                  <MenuItem href="/cart" onClick={close}>
                    Giỏ hàng
                  </MenuItem>
                  {user.role !== "USER" && (
                    <MenuItem
                      href={user.role === "SELLER" ? "/seller/dashboard" : "/admin/dashboard"}
                      onClick={close}
                    >
                      {user.role === "SELLER" ? "Khu vực bán hàng" : "Khu vực quản trị"}
                    </MenuItem>
                  )}
                  <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
                  <MenuItem
                    danger
                    onClick={() => {
                      close();
                      void logout().then(() => router.replace("/"));
                    }}
                  >
                    Đăng xuất
                  </MenuItem>
                </>
              )}
            </Dropdown>
          )}
        </div>
      </div>

      {/* Mobile cart shortcut under nav row */}
      {!loading && user != null && (
        <div className="flex gap-1 border-t border-zinc-100 px-4 py-1.5 sm:hidden dark:border-zinc-900">
          <Link
            href="/cart"
            className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            🛒 Giỏ hàng
          </Link>
          <Link
            href="/orders"
            className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            Đơn hàng
          </Link>
        </div>
      )}
    </header>
  );
}
