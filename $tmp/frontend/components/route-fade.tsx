"use client";

// Fades page content in on route change (opacity/translate, ~280ms).
// Non-blocking: never delays navigation, purely cosmetic.

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function RouteFade({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="nm-page">
      {children}
    </div>
  );
}
