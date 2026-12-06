"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "../lib/auth-context";
import { UserSocketProvider } from "../lib/user-socket";
import { ToastProvider } from "../components/ui";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <UserSocketProvider>
        <ToastProvider>{children}</ToastProvider>
      </UserSocketProvider>
    </AuthProvider>
  );
}
