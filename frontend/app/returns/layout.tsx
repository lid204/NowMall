"use client";

import type { ReactNode } from "react";
import { RequireRole } from "../../components/require-role";

// Buyer return requests only. Seller/admin return handling lives under
// /seller/returns and /admin/returns.
export default function ReturnsLayout({ children }: { children: ReactNode }) {
  return <RequireRole role="USER">{children}</RequireRole>;
}
