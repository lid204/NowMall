"use client";

import type { ReactNode } from "react";
import { RequireRole } from "../../components/require-role";

// Checkout is buyer-only; seller/admin accounts use their workspace wallets
// and order screens instead.
export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return <RequireRole role="USER">{children}</RequireRole>;
}
