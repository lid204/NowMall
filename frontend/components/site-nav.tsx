"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../lib/auth-context";
import { catalogApi, type Product } from "../lib/api";
import { fmtPrice } from "../lib/format";
import { cn, Dropdown, MenuItem } from "./ui";
import { NotificationBell } from "./notification-bell";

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
  const [searchOpen, setSearchOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Product[] | null>(null);
  const [searching, setSearching] = useState(false);
  const inWorkspace = pathname.startsWith("/seller") || pathname.startsWith("/admin");
  const isHome = pathname === "/";

  useEffect(() => {
    if (inWorkspace || !isHome) return undefined;
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [inWorkspace, isHome]);

  // Debounced suggestions from the real catalog API — no fake/trending/history data.
  useEffect(() => {
    if (!searchOpen) return undefined;
    const term = search.trim();
    if (term.length < 2) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      catalogApi
        .products({ search: term, limit: 5 })
        .then((r) => {
          if (!cancelled) {
            setSuggestions(r.data);
            setSearching(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSuggestions([]);
            setSearching(false);
          }
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, searchOpen]);

  // Close panel on Escape / outside pointer-down (listeners cleaned up).
  useEffect(() => {
    if (!searchOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSearchOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      const el = document.getElementById("nav-search-root");
      if (el != null && !el.contains(e.target as Node)) setSearchOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [searchOpen]);

  if (inWorkspace) return null;

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    setSearchOpen(false);
    router.push(q ? `/products?search=${encodeURIComponent(q)}` : "/products");
  };

  const linkClass = (active: boolean) =>
    cn(
      "rounded-lg px-3 py-2 text-sm transition-colors",
      active
        ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100",
    );

  // Keep the homepage header readable over its warm editorial palette.
  const headerTone = isHome
    ? scrolled
      ? "border-zinc-200/80 bg-[#f4f1ec]/95 shadow-sm backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/90"
      : "border-transparent bg-[#f4f1ec] dark:border-transparent dark:bg-zinc-950"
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
        <form
          id="nav-search-root"
          onSubmit={onSearch}
          onFocus={() => setSearchOpen(true)}
          className="relative order-3 w-full sm:order-none sm:w-auto sm:flex-1 sm:max-w-md"
        >
          <label htmlFor="nav-search" className="sr-only">
            Tìm kiếm sản phẩm
          </label>
          <div className="relative">
            <input
              id="nav-search"
              value={search}
              onChange={(e) => {
                const v = e.target.value;
                setSearch(v);
                if (v.trim().length >= 2) setSearching(true);
                else {
                  setSuggestions(null);
                  setSearching(false);
                }
                if (!searchOpen && v.length > 0) setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="Tìm sản phẩm trên NowMall..."
              autoComplete="off"
              className="h-9 w-full rounded-full border border-zinc-300 bg-zinc-50 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-950"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            >
              🔍
            </span>
          </div>

          {searchOpen && (
            <div className="nm-search-panel absolute left-0 right-0 z-50 mx-4 mt-2 max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl sm:mx-0 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="max-h-[50vh] overflow-y-auto p-3">
                {/* TÌM KIẾM — submit row mirrors the input */}
                <div className="mb-3 rounded-xl bg-zinc-50 px-3 py-2.5 dark:bg-zinc-900">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">Tìm kiếm</p>
                  {search.trim().length > 0 ? (
                    <button
                      type="submit"
                      className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-zinc-800 hover:bg-white dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <span className="text-zinc-400">🔍</span>
                      Tìm “{search.trim()}”
                    </button>
                  ) : (
                    <p className="mt-1 text-xs text-zinc-500">Nhập từ khóa để bắt đầu tìm kiếm.</p>
                  )}
                </div>

                {/* Gợi ý từ sản phẩm thực (catalog API) — only if query ≥ 2 chars */}
                {search.trim().length >= 2 && (
                  <>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">Gợi ý sản phẩm</p>
                    {searching ? (
                      <p className="py-6 text-center text-sm text-zinc-500">Đang tìm…</p>
                    ) : suggestions == null ? null : suggestions.length === 0 ? (
                      <p className="rounded-lg bg-zinc-50 py-4 text-center text-sm text-zinc-500 dark:bg-zinc-900">Không có gợi ý phù hợp.</p>
                    ) : (
                      <ul className="space-y-1">
                        {suggestions.map((p) => (
                          <li key={p.id}>
                            <Link
                              href={`/products/${p.id}`}
                              onClick={() => setSearchOpen(false)}
                              className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900"
                            >
                              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-900">
                                {p.images?.[0]?.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={p.images[0].imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                                ) : (
                                  <div className="flex h-full items-center justify-center text-[10px] text-zinc-400">–</div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{p.name}</p>
                                <p className="text-xs text-rose-600">{fmtPrice(p.finalPrice)}</p>
                              </div>
                              <span aria-hidden="true" className="text-xs text-zinc-400">→</span>
                            </Link>
                          </li>
                        ))}
                        {/* See all results for the query */}
                        <li>
                          <button
                            type="submit"
                            className="w-full rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
                          >
                            Xem tất cả kết quả cho “{search.trim()}”
                          </button>
                        </li>
                      </ul>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </form>

        <nav className="flex items-center gap-1" aria-label="Điều hướng chính">
          <Link href="/products" className={linkClass(pathname.startsWith("/products"))}>
            Sản phẩm
          </Link>
          <Link href="/livestreams" className={linkClass(pathname.startsWith("/livestreams"))}>
            Livestream
          </Link>
          {!loading && user?.role === "USER" && (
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
            <>
              <NotificationBell />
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
                  {user.role === "USER" && (
                    <>
                      <MenuItem href="/orders" onClick={close}>
                        Đơn hàng
                      </MenuItem>
                      <MenuItem href="/returns/me" onClick={close}>
                        Trả hàng
                      </MenuItem>
                      <MenuItem href="/cart" onClick={close}>
                        Giỏ hàng
                      </MenuItem>
                    </>
                  )}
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
            </>
          )}
        </div>
      </div>

      {/* Mobile cart shortcut under nav row */}
      {!loading && user?.role === "USER" && (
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
