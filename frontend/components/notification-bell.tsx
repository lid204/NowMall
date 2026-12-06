"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../lib/auth-context";
import {
  notificationsApi,
  type AppNotification,
  type NotificationScope,
  type NotificationUnreadByScope,
} from "../lib/api";
import {
  useUserSocket,
} from "../lib/user-socket";
import { errMsg, fmtDateTime } from "../lib/format";
import { cn, Dropdown } from "./ui";

const EMPTY_UNREAD: NotificationUnreadByScope = { all: 0, order: 0, promo: 0 };

function scopeKey(scope: NotificationScope): keyof NotificationUnreadByScope {
  return scope.toLowerCase() as keyof NotificationUnreadByScope;
}

function isInScope(row: AppNotification, scope: NotificationScope): boolean {
  return scope === "ALL" || row.type === scope;
}

export function NotificationBell({ placement = "end" }: { placement?: "start" | "end" }) {
  const { user } = useAuth();
  const socket = useUserSocket();
  const router = useRouter();
  const [rows, setRows] = useState<AppNotification[]>([]);
  const [unreadByScope, setUnreadByScope] = useState<NotificationUnreadByScope>(EMPTY_UNREAD);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<NotificationScope>("ALL");
  const loadSequence = useRef(0);
  const readSequence = useRef(0);
  const readQueue = useRef<Promise<void>>(Promise.resolve());

  const load = useCallback(async () => {
    if (user == null) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    try {
      const result = await notificationsApi.list();
      if (sequence !== loadSequence.current) return;
      setRows(result.data);
      setUnreadByScope(result.unreadByScope);
      setError(null);
    } catch (reason: unknown) {
      if (sequence === loadSequence.current) {
        setError(errMsg(reason, "Không tải được thông báo."));
      }
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }, [user]);

  const markScopeRead = useCallback(async (scope: NotificationScope) => {
    const sequence = ++readSequence.current;
    // Invalidate an in-flight list request so stale unread data cannot restore
    // badges after this optimistic read.
    loadSequence.current += 1;
    setRows((current) => current.map((row) => (
      !row.isRead && isInScope(row, scope) ? { ...row, isRead: true } : row
    )));
    setUnreadByScope((current) => {
      if (scope === "ALL") return EMPTY_UNREAD;
      const readCount = current[scopeKey(scope)];
      return {
        ...current,
        all: Math.max(0, current.all - readCount),
        [scopeKey(scope)]: 0,
      };
    });

    const request = readQueue.current.then(() => notificationsApi.markAllRead(scope));
    readQueue.current = request.then(() => undefined, () => undefined);
    try {
      const result = await request;
      if (sequence !== readSequence.current) return;
      setUnreadByScope(result.unreadByScope);
      setError(null);
      void load();
    } catch (reason: unknown) {
      if (sequence !== readSequence.current) return;
      setError(errMsg(reason, "Không thể đánh dấu thông báo đã đọc."));
      void load();
    }
  }, [load]);

  useEffect(() => {
    if (user == null) {
      loadSequence.current += 1;
      readSequence.current += 1;
      setRows([]);
      setUnreadByScope(EMPTY_UNREAD);
      return undefined;
    }
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load, user]);

  useEffect(() => {
    if (socket == null) return undefined;
    const onNotification = () => void load();
    socket.on("notification:new", onNotification);
    return () => {
      socket.off("notification:new", onNotification);
    };
  }, [load, socket]);

  const visible = useMemo(
    () => rows.filter((row) => isInScope(row, filter)),
    [filter, rows],
  );

  if (user == null) return null;

  const openNotification = async (row: AppNotification, close: () => void) => {
    close();
    if (!row.isRead) {
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, isRead: true } : item));
      setUnreadByScope((current) => {
        const typedScope = row.type === "ORDER" || row.type === "PROMO" ? row.type : null;
        return {
          ...current,
          all: Math.max(0, current.all - 1),
          ...(typedScope == null
            ? {}
            : { [scopeKey(typedScope)]: Math.max(0, current[scopeKey(typedScope)] - 1) }),
        };
      });
      try {
        await notificationsApi.markRead(row.id);
      } catch {
        void load();
      }
    }
    window.dispatchEvent(new CustomEvent("notification:navigate", {
      detail: { link: row.link, notificationId: row.id },
    }));
    router.push(row.link);
  };

  const chooseFilter = (scope: NotificationScope) => {
    setFilter(scope);
    void markScopeRead(scope);
  };

  return (
    <Dropdown
      placement={placement}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={() => {
            toggle();
            if (!open) {
              void load();
              void markScopeRead(filter);
            }
          }}
          aria-label={unreadByScope.all > 0 ? `${unreadByScope.all} thông báo chưa đọc` : "Thông báo"}
          aria-expanded={open}
          className="relative flex h-9 w-9 items-center justify-center rounded-full border border-zinc-300 bg-white text-lg hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
        >
          <span aria-hidden="true">🔔</span>
          {unreadByScope.all > 0 && (
            <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-5 text-white">
              {unreadByScope.all > 99 ? "99+" : unreadByScope.all}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div className="w-[min(22rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)]">
          <div className="flex items-center justify-between gap-3 px-2 py-1.5">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">Thông báo</p>
            <button type="button" onClick={() => void markScopeRead(filter)} disabled={unreadByScope[scopeKey(filter)] === 0} className="text-xs font-medium text-blue-600 disabled:text-zinc-400">
              Đánh dấu mục này đã đọc
            </button>
          </div>
          <div className="my-1 grid grid-cols-3 gap-1 border-y border-zinc-100 py-2 dark:border-zinc-800" role="tablist" aria-label="Lọc thông báo">
            {([["ALL", "Tất cả"], ["ORDER", "Đơn hàng"], ["PROMO", "Khuyến mãi"]] as const).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => chooseFilter(key)} className={cn("rounded-lg px-2 py-1.5 text-xs", filter === key ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900")}>
                {label}{unreadByScope[scopeKey(key)] > 0 ? ` (${unreadByScope[scopeKey(key)]})` : ""}
              </button>
            ))}
          </div>
          {loading && rows.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-zinc-500">Đang tải thông báo…</p>
          ) : error != null ? (
            <div className="px-3 py-5 text-center text-sm text-red-600"><p>{error}</p><button type="button" onClick={() => void load()} className="mt-2 underline">Thử lại</button></div>
          ) : visible.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-zinc-500">Không có thông báo trong mục này.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {visible.map((row) => (
                <li key={row.id}>
                  <button type="button" onClick={() => void openNotification(row, close)} className={cn("w-full border-b border-zinc-100 px-3 py-3 text-left last:border-0 dark:border-zinc-800", !row.isRead && "bg-blue-50/70 dark:bg-blue-950/20")}>
                    <div className="flex items-start gap-2">
                      <span className="mt-1" aria-hidden="true">{row.type === "ORDER" ? "📦" : row.type === "PROMO" ? "🏷️" : "ℹ️"}</span>
                      <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">{row.title}</span><span className="mt-0.5 block text-xs text-zinc-600 dark:text-zinc-400">{row.message}</span><span className="mt-1 block text-[11px] text-zinc-400">{fmtDateTime(row.createdAt)}</span></span>
                      {!row.isRead && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Chưa đọc" />}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dropdown>
  );
}
