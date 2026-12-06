"use client";

import type { ReactNode } from "react";
import { RequireRole } from "../../components/require-role";

// Cart is a buyer-only flow. Seller/admin accounts are redirected to their
// own workspace instead of seeing buyer purchase UI.
export default function CartLayout({ children }: { children: ReactNode }) {
  return <RequireRole role="USER">{children}</RequireRole>;
}
