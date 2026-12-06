"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { authApi } from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { errMsg } from "../lib/format";
import { Alert, Button, Card, Input, LoadingState } from "./ui";

const UNLOCK_DURATION_MS = 15 * 60 * 1000;
const STORAGE_PREFIX = "nowmall.finance-unlocked-until";

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}:${userId}`;
}

function readExpiry(key: string): number | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw == null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function writeExpiry(key: string, expiry: number): void {
  try {
    window.sessionStorage.setItem(key, String(expiry));
  } catch {
    // The in-memory expiry still keeps the current mounted gate usable.
  }
}

function removeExpiry(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // A blocked storage API must not prevent the immediate in-memory lock.
  }
}

function FinanceGateSession({ userId, children }: { userId: string; children: ReactNode }) {
  const key = storageKey(userId);
  const [unlockedUntil, setUnlockedUntil] = useState<number | null>(() => {
    const expiry = readExpiry(key);
    if (expiry == null || expiry <= Date.now()) {
      removeExpiry(key);
      return null;
    }
    return expiry;
  });
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expiryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lock = useCallback(() => {
    removeExpiry(key);
    setUnlockedUntil(null);
    setPassword("");
    setError(null);
  }, [key]);

  const syncFromSession = useCallback(() => {
    const expiry = readExpiry(key);
    if (expiry != null && expiry > Date.now()) {
      setUnlockedUntil(expiry);
    } else {
      removeExpiry(key);
      setUnlockedUntil(null);
    }
  }, [key]);

  useEffect(() => {
    const onActivity = () => syncFromSession();
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncFromSession();
    };
    window.addEventListener("focus", onActivity);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onActivity);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [syncFromSession]);

  useEffect(() => {
    if (expiryTimer.current != null) clearTimeout(expiryTimer.current);
    if (unlockedUntil == null) return;
    const delay = Math.max(0, unlockedUntil - Date.now());
    expiryTimer.current = setTimeout(lock, delay);
    return () => {
      if (expiryTimer.current != null) clearTimeout(expiryTimer.current);
    };
  }, [lock, unlockedUntil]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await authApi.verifyPassword(password);
      const expiry = Date.now() + UNLOCK_DURATION_MS;
      writeExpiry(key, expiry);
      setUnlockedUntil(expiry);
    } catch (requestError: unknown) {
      setError(errMsg(requestError, "Không thể xác minh mật khẩu."));
    } finally {
      setPassword("");
      setSubmitting(false);
    }
  };

  if (unlockedUntil == null) {
    return (
      <div className="mx-auto max-w-lg py-8">
        <Card className="p-5 sm:p-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 text-xl dark:bg-zinc-900" aria-hidden="true">
            🔒
          </div>
          <h1 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Xác minh để mở khu vực tài chính
          </h1>
          <p className="mt-1 text-sm leading-6 text-zinc-500">
            Nhập lại mật khẩu tài khoản seller. Sau khi xác minh, báo cáo doanh thu và ví bán hàng sẽ được mở trong 15 phút ở tab này.
          </p>
          <form className="mt-5 space-y-4" onSubmit={onSubmit}>
            <Input
              label="Mật khẩu hiện tại"
              type="password"
              autoComplete="current-password"
              minLength={8}
              maxLength={100}
              required
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={error}
            />
            {error != null && <Alert tone="error">Mật khẩu chưa đúng hoặc phiên đăng nhập không còn hợp lệ.</Alert>}
            <Button type="submit" loading={submitting} disabled={password.length < 8} className="w-full">
              Mở khóa tài chính
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={lock}>
          Khóa màn hình tài chính
        </Button>
      </div>
      {children}
    </div>
  );
}

export function FinancePasswordGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) return <LoadingState label="Đang kiểm tra khóa tài chính..." />;
  if (user == null) return null;
  return (
    <FinanceGateSession key={user.id} userId={user.id}>
      {children}
    </FinanceGateSession>
  );
}
