// Compact NowMall footer — navigation + support only, no sales CTAs.

import Link from "next/link";

const COLS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Mua sắm",
    links: [
      { label: "Sản phẩm", href: "/products" },
      { label: "Livestream", href: "/livestreams" },
      { label: "Danh mục", href: "/products" },
      { label: "Giỏ hàng", href: "/cart" },
    ],
  },
  {
    title: "Tài khoản",
    links: [
      { label: "Đơn hàng", href: "/orders" },
      { label: "Đánh giá của tôi", href: "/reviews/me" },
      { label: "Trả hàng", href: "/returns/me" },
      { label: "Tài khoản", href: "/account" },
    ],
  },
  {
    title: "Hỗ trợ",
    links: [
      { label: "Thanh toán VNPAY (Sandbox)", href: "/checkout" },
      { label: "Theo dõi đơn hàng", href: "/orders" },
      { label: "Trả hàng & hoàn tiền", href: "/returns/me" },
    ],
  },
  {
    title: "Đối tác",
    links: [
      { label: "Khu vực bán hàng", href: "/seller/dashboard" },
      { label: "Khu vực quản trị", href: "/admin/dashboard" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-black">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-1">
            <Link href="/" className="text-lg font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
              NowMall
            </Link>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Thương mại điện tử tích hợp livestream. Thanh toán online qua VNPAY.
            </p>
          </div>
          {COLS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{col.title}</p>
              <ul className="mt-3 space-y-2">
                {col.links.map((l) => (
                  <li key={`${col.title}-${l.label}`}>
                    <Link
                      href={l.href}
                      className="text-sm text-zinc-500 transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-col gap-2 border-t border-zinc-100 pt-5 text-xs text-zinc-400 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-900">
          <p>© {new Date().getFullYear()} NowMall. All rights reserved.</p>
          <p>VNPAY Sandbox · Không áp dụng COD.</p>
        </div>
      </div>
    </footer>
  );
}
