// Domain-grouped navigation for SELLER / ADMIN shells (business-oriented,
// no technical route dumps).

export interface NavItem {
  href: string;
  label: string;
}

export interface NavGroup {
  title?: string;
  items: NavItem[];
}

export const SELLER_NAV: NavGroup[] = [
  { items: [{ href: "/seller/dashboard", label: "Dashboard" }] },
  {
    title: "Cửa hàng",
    items: [
      { href: "/seller/products", label: "Sản phẩm" },
      { href: "/seller/inventory", label: "Kho hàng" },
      { href: "/seller/reviews", label: "Đánh giá" },
    ],
  },
  {
    title: "Đơn hàng",
    items: [
      { href: "/seller/orders", label: "Đơn hàng" },
      { href: "/seller/returns", label: "Trả hàng" },
    ],
  },
  { title: "Livestream", items: [{ href: "/seller/livestreams", label: "Livestream" }] },
  { title: "Phân tích", items: [{ href: "/seller/analytics", label: "Phân tích" }, { href: "/seller/wallet", label: "Ví bán hàng" }] },
  { title: "Cài đặt", items: [{ href: "/seller/shop", label: "Thông tin shop" }] },
];

export const ADMIN_NAV: NavGroup[] = [
  { items: [{ href: "/admin/dashboard", label: "Dashboard" }] },
  {
    title: "Kinh doanh",
    items: [
      { href: "/admin/products", label: "Sản phẩm" },
      { href: "/admin/shops", label: "Cửa hàng" },
      { href: "/admin/orders", label: "Đơn hàng" },
      { href: "/admin/returns", label: "Trả hàng & Hoàn tiền" },
      { href: "/admin/inventory", label: "Kho hàng" },
    ],
  },
  {
    title: "Tài chính",
    items: [
      { href: "/admin/finance", label: "Tổng quan" },
      { href: "/admin/finance?tab=transactions", label: "Giao dịch" },
      { href: "/admin/finance?tab=settlements", label: "Đối soát Seller" },
      { href: "/admin/withdrawals", label: "Rút tiền" },
    ],
  },
  {
    title: "Livestream",
    items: [{ href: "/admin/livestreams", label: "Super Live" }],
  },
  { title: "Quản trị", items: [{ href: "/admin/users", label: "Người dùng" }, { href: "/admin/reports", label: "Báo cáo" }] },
  { title: "Cài đặt", items: [{ href: "/admin/categories", label: "Danh mục" }] },
];
