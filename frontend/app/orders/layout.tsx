"use client";

import type { ReactNode } from "react";
import { RequireRole } from "../../components/require-role";

// Buyer order history only. Seller/admin order management lives under
// /seller/orders and /admin/orders.
export default function OrdersLayout({ children }: { children: ReactNode }) {
  return <RequireRole role="USER">{children}</RequireRole>;
}
