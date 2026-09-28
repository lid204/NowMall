"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "../lib/auth-context";

const linkClass = (active: boolean) =>
  `rounded-md px-3 py-1.5 text-sm ${
    active
      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
  }`;

export function SiteNav() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();

  return (
    <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-black">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
        <Link href="/" className="mr-4 text-base font-semibold text-zinc-900 dark:text-zinc-50">
          NowMall
        </Link>
        <Link href="/products" className={linkClass(pathname.startsWith("/products"))}>
          Sản phẩm
        </Link>
        <Link href="/shops" className={linkClass(pathname.startsWith("/shops"))}>
          Shops
        </Link>
        <Link href="/livestreams" className={linkClass(pathname.startsWith("/livestreams"))}>
          Livestreams
        </Link>
        {!loading && user != null && (
          <Link href="/cart" className={linkClass(pathname.startsWith("/cart"))}>
            Giỏ hàng
          </Link>
        )}
        {!loading && user != null && (
          <Link href="/orders" className={linkClass(pathname.startsWith("/orders"))}>
            Đơn hàng
          </Link>
        )}
        {!loading && user?.role === "USER" && (
          <>
            <Link href="/reviews/me" className={linkClass(pathname.startsWith("/reviews"))}>
              Đánh giá
            </Link>
            <Link href="/returns/me" className={linkClass(pathname.startsWith("/returns"))}>
              Trả hàng
            </Link>
          </>
        )}
        {!loading && user?.role === "SELLER" && (
          <>
            <Link href="/seller/dashboard" className={linkClass(pathname.startsWith("/seller/dashboard"))}>
              Dashboard
            </Link>
            <Link href="/seller/shop" className={linkClass(pathname.startsWith("/seller/shop"))}>
              Shop của tôi
            </Link>
            <Link href="/seller/products" className={linkClass(pathname.startsWith("/seller/products"))}>
              Quản lý SP
            </Link>
            <Link href="/seller/inventory" className={linkClass(pathname.startsWith("/seller/inventory"))}>
              Kho
            </Link>
            <Link href="/seller/orders" className={linkClass(pathname.startsWith("/seller/orders"))}>
              Đơn hàng
            </Link>
            <Link href="/seller/returns" className={linkClass(pathname.startsWith("/seller/returns"))}>
              Trả hàng
            </Link>
            <Link href="/seller/livestreams" className={linkClass(pathname.startsWith("/seller/livestreams"))}>
              Livestreams
            </Link>
          </>
        )}
        {!loading && user?.role === "ADMIN" && (
          <>
            <Link href="/admin/dashboard" className={linkClass(pathname.startsWith("/admin/dashboard"))}>
              Dashboard
            </Link>
            <Link href="/admin/finance" className={linkClass(pathname.startsWith("/admin/finance"))}>
              Tài chính
            </Link>
            <Link href="/admin/categories" className={linkClass(pathname.startsWith("/admin/categories"))}>
              Categories
            </Link>
            <Link href="/admin/shops" className={linkClass(pathname.startsWith("/admin/shops"))}>
              Shops
            </Link>
            <Link href="/admin/products" className={linkClass(pathname.startsWith("/admin/products"))}>
              Products
            </Link>
            <Link href="/admin/inventory" className={linkClass(pathname.startsWith("/admin/inventory"))}>
              Kho
            </Link>
            <Link href="/admin/orders" className={linkClass(pathname.startsWith("/admin/orders"))}>
              Đơn hàng
            </Link>
            <Link href="/admin/returns" className={linkClass(pathname.startsWith("/admin/returns"))}>
              Trả hàng
            </Link>
            <Link href="/admin/refunds" className={linkClass(pathname.startsWith("/admin/refunds"))}>
              Hoàn tiền
            </Link>
            <Link href="/admin/livestreams" className={linkClass(pathname.startsWith("/admin/livestreams"))}>
              Super Live
            </Link>
          </>
        )}
        <div className="ml-auto flex items-center gap-3">
          {!loading && user == null && (
            <>
              <Link href="/login" className="text-sm text-zinc-600 hover:text-zinc-900 dark:text-zinc-400">
                Đăng nhập
              </Link>
              <Link
                href="/register"
                className="rounded-full bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
              >
                Đăng ký
              </Link>
            </>
          )}
          {!loading && user != null && (
            <>
              <span className="text-sm text-zinc-500">
                {user.fullName} · {user.role}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="rounded-md px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
              >
                Đăng xuất
              </button>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
