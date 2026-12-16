"use client";

// NowMall design system — single source of truth for UI primitives.
// All pages must compose these instead of re-inventing Tailwind blocks.

import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import Link from "next/link";
import { useParallax } from "./parallax";
import {
  fmtPrice,
  ORDER_STATUS_LABELS,
  REFUND_STATUS_LABELS,
  RETURN_STATUS_LABELS,
  statusLabel,
} from "../lib/format";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

// ── Button ────────────────────────────────────────────────────────────

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "success" | "purple";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-zinc-900 text-white hover:bg-zinc-700 active:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white",
  secondary:
    "bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700",
  outline:
    "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-300 dark:hover:bg-zinc-900",
  ghost:
    "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100",
  danger:
    "bg-rose-600 text-white hover:bg-rose-700 disabled:hover:bg-rose-600",
  success:
    "bg-emerald-600 text-white hover:bg-emerald-700 disabled:hover:bg-emerald-600",
  purple:
    "bg-purple-600 text-white hover:bg-purple-700 disabled:hover:bg-purple-600",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-sm",
};

export function buttonClass(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
  extra?: string,
): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-200",
    "hover:-translate-y-px active:translate-y-0 hover:shadow-sm active:shadow-none",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100",
    "disabled:cursor-not-allowed disabled:opacity-50 disabled:translate-y-0 disabled:shadow-none",
    BUTTON_VARIANTS[variant],
    BUTTON_SIZES[size],
    extra,
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  children,
  className,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(buttonClass(variant, size), className)}
      {...rest}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant = "primary",
  size = "md",
  children,
  className,
}: {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={cn(buttonClass(variant, size), className)}>
      {children}
    </Link>
  );
}

// ── Spinner / Skeleton ────────────────────────────────────────────────

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      className={cn("animate-spin", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800", className)} />;
}

// ── Form primitives ───────────────────────────────────────────────────

const FIELD_CLASS =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 transition-shadow duration-200 " +
  "focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 " +
  "disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:text-zinc-500 " +
  "dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:ring-zinc-100/10";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string | null;
}

export function Input({ label, hint, error, id, className, ...rest }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className="w-full">
      {label != null && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error != null || undefined}
        className={cn(FIELD_CLASS, error != null && "border-rose-500", className)}
        {...rest}
      />
      {error != null && <p className="mt-1 text-xs text-rose-600">{error}</p>}
      {error == null && hint != null && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string | null;
}

export function Select({ label, error, id, className, children, ...rest }: SelectProps) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className="w-full">
      {label != null && (
        <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={cn(FIELD_CLASS, "appearance-none pr-8", error != null && "border-rose-500", className)}
        {...rest}
      >
        {children}
      </select>
      {error != null && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string | null;
}

export function Textarea({ label, hint, error, id, className, ...rest }: TextareaProps) {
  const autoId = useId();
  const areaId = id ?? autoId;
  return (
    <div className="w-full">
      {label != null && (
        <label htmlFor={areaId} className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {label}
        </label>
      )}
      <textarea
        id={areaId}
        aria-invalid={error != null || undefined}
        className={cn(FIELD_CLASS, "min-h-20 resize-y", error != null && "border-rose-500", className)}
        {...rest}
      />
      {error != null && <p className="mt-1 text-xs text-rose-600">{error}</p>}
      {error == null && hint != null && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

// ── Card / PageHeader / StatCard ──────────────────────────────────────

export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "li" | "article";
}) {
  return (
    <Tag
      className={cn(
        "rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back != null && (
          <Link
            href={back.href}
            className="mb-1 inline-block text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            ← {back.label}
          </Link>
        )}
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">{title}</h1>
        {description != null && <p className="mt-1 text-sm text-zinc-500">{description}</p>}
      </div>
      {actions != null && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  accent?: "success" | "warning" | "danger" | "info";
}) {
  const accentClass =
    accent === "success"
      ? "text-emerald-600"
      : accent === "warning"
        ? "text-amber-600"
        : accent === "danger"
          ? "text-rose-600"
          : accent === "info"
            ? "text-sky-600"
            : undefined;
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-50", accentClass)}>
        {value}
      </p>
      {sub != null && <p className="mt-0.5 text-xs text-zinc-400">{sub}</p>}
    </Card>
  );
}

// ── Badge ─────────────────────────────────────────────────────────────

export type BadgeTone = "neutral" | "success" | "warning" | "error" | "info";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  success: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  warning: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  error: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
  info: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const ORDER_TONES: Record<string, BadgeTone> = {
  PREPARING: "warning",
  PACKED: "info",
  SHIPPING: "info",
  ARRIVED: "info",
  DELIVERED: "success",
  CANCELLED: "error",
};

export function OrderStatusBadge({ status }: { status: string }) {
  return <Badge tone={ORDER_TONES[status] ?? "neutral"}>{statusLabel(ORDER_STATUS_LABELS, status)}</Badge>;
}

const RETURN_TONES: Record<string, BadgeTone> = {
  REQUESTED: "warning",
  PENDING: "warning",
  APPROVED: "info",
  REJECTED: "error",
  CANCELLED: "neutral",
  RECEIVED: "info",
  REFUNDING: "warning",
  COMPLETED: "success",
};

export function ReturnStatusBadge({ status }: { status: string }) {
  return <Badge tone={RETURN_TONES[status] ?? "neutral"}>{statusLabel(RETURN_STATUS_LABELS, status)}</Badge>;
}

const REFUND_TONES: Record<string, BadgeTone> = {
  PENDING: "warning",
  PROCESSING: "info",
  COMPLETED: "success",
  FAILED: "error",
  CANCELLED: "neutral",
};

export function RefundStatusBadge({ status }: { status: string }) {
  return <Badge tone={REFUND_TONES[status] ?? "neutral"}>{statusLabel(REFUND_STATUS_LABELS, status)}</Badge>;
}

// ── States: Loading / Empty / Error ───────────────────────────────────

export function LoadingState({ label = "Đang tải..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-300 py-12 text-zinc-500 dark:border-zinc-700">
      <Spinner className="h-6 w-6" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 px-6 py-12 text-center dark:border-zinc-700">
      <div className="text-3xl text-zinc-300 dark:text-zinc-600" aria-hidden="true">
        {icon ?? "□"}
      </div>
      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{title}</p>
      {description != null && <p className="max-w-md text-sm text-zinc-500">{description}</p>}
      {action != null && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-6 py-10 text-center dark:border-rose-900 dark:bg-rose-950/30"
    >
      <p className="text-sm text-rose-700 dark:text-rose-300">{message}</p>
      {onRetry != null && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}

// ── Alert (inline) ────────────────────────────────────────────────────

export function Alert({
  tone = "info",
  children,
  onClose,
  className,
}: {
  tone?: "info" | "success" | "warning" | "error";
  children: ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  const tones = {
    info: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
    success:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
    warning:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
    error:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200",
  } as const;
  return (
    <div role="status" className={cn("flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm", tones[tone], className)}>
      <div className="min-w-0">{children}</div>
      {onClose != null && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thông báo"
          className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100"
        >
          ✕
        </button>
      )}
    </div>
  );
}

// ── Tabs ──────────────────────────────────────────────────────────────

export interface TabItem {
  key: string;
  label: string;
  href?: string;
}

export function Tabs({
  items,
  active,
  onChange,
  className,
}: {
  items: TabItem[];
  active: string;
  onChange?: (key: string) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "flex gap-1 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900",
        className,
      )}
    >
      {items.map((t) => {
        const isActive = t.key === active;
        const cls = cn(
          "shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200",
          isActive
            ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
            : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
        );
        if (t.href != null) {
          return (
            <Link key={t.key} href={t.href} className={cls} aria-current={isActive ? "page" : undefined}>
              {t.label}
            </Link>
          );
        }
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange?.(t.key)}
            className={cls}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

// ── Table ─────────────────────────────────────────────────────────────

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("w-full overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800", className)}>
      <table className="w-full min-w-[640px] border-collapse bg-white text-sm dark:bg-zinc-950">
        {children}
      </table>
    </div>
  );
}

/**
 * Keeps long operational/report tables compact without discarding data.
 * Pass table rows as children; the first `initialRows` stay visible until the
 * user explicitly expands the disclosure.
 */
export function BoundedTableBody({
  children,
  initialRows = 5,
  colSpan,
}: {
  children: ReactNode;
  initialRows?: number;
  colSpan: number;
}) {
  const rows = Children.toArray(children);
  const [expanded, setExpanded] = useState(false);
  const visibleRows = expanded ? rows : rows.slice(0, initialRows);
  const hiddenCount = Math.max(0, rows.length - initialRows);

  return (
    <tbody>
      {visibleRows}
      {hiddenCount > 0 && (
        <tr>
          <TD colSpan={colSpan} className="border-b-0 bg-zinc-50/70 py-2 text-center dark:bg-zinc-900/60">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-600 underline-offset-4 hover:bg-zinc-100 hover:text-zinc-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100"
            >
              {expanded ? "Thu gọn" : `Xem thêm (${hiddenCount})`}
            </button>
          </TD>
        </tr>
      )}
    </tbody>
  );
}

export function TH({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return (
    <th
      colSpan={colSpan}
      className={cn(
        "border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function TD({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return (
    <td
      colSpan={colSpan}
      className={cn("border-b border-zinc-100 px-4 py-3 align-middle text-zinc-700 dark:border-zinc-900 dark:text-zinc-300", className)}
    >
      {children}
    </td>
  );
}

// ── Pagination ────────────────────────────────────────────────────────

export function Pagination({
  page,
  totalPages,
  total,
  onChange,
  unitLabel,
}: {
  page: number;
  totalPages: number;
  total?: number;
  onChange: (page: number) => void;
  unitLabel?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-sm">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Trước
      </Button>
      <span className="text-zinc-500">
        Trang {page} / {totalPages}
        {total != null && unitLabel != null ? ` · ${total.toLocaleString("vi-VN")} ${unitLabel}` : ""}
      </span>
      <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Sau
      </Button>
    </div>
  );
}

// ── Modal / ConfirmDialog / Drawer ────────────────────────────────────

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <button
        type="button"
        aria-label="Đóng"
        className="nm-backdrop absolute inset-0 bg-black/40"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        className={cn(
          "nm-modal relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-zinc-950 sm:max-w-lg sm:rounded-2xl",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            ✕
          </button>
        </div>
        <div className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">{children}</div>
        {footer != null && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? "danger" : "primary"} size="sm" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Đóng" className="nm-backdrop absolute inset-0 bg-black/40" onClick={onClose} tabIndex={-1} />
      <div className="nm-drawer absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl dark:bg-zinc-950">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <span className="font-semibold">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{children}</div>
      </div>
    </div>
  );
}

// ── Dropdown ──────────────────────────────────────────────────────────

export function Dropdown({
  trigger,
  children,
  align,
  placement = "end",
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  /** @deprecated Use placement. */
  align?: "start" | "end";
  placement?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const resolvedPlacement = align ?? placement;

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e: MouseEvent) => {
      if (ref.current != null && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open && (
        <div
          className={cn(
            "nm-menu absolute z-40 mt-2 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg dark:border-zinc-800 dark:bg-zinc-950 sm:min-w-48",
            "max-sm:fixed max-sm:inset-x-4 max-sm:top-16 max-sm:mt-0",
            resolvedPlacement === "end" ? "right-0" : "left-0",
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  children,
  onClick,
  href,
  danger = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
}) {
  const cls = cn(
    "flex w-full items-center rounded-lg px-3 py-2 text-left text-sm",
    danger
      ? "text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
      : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900",
  );
  if (href != null) {
    return (
      <Link href={href} className={cls} onClick={onClick}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick}>
      {children}
    </button>
  );
}

// ── Toast ─────────────────────────────────────────────────────────────

export interface ToastItem {
  id: number;
  tone: "success" | "error" | "info";
  message: string;
}

interface ToastContextValue {
  push: (tone: ToastItem["tone"], message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const push = useCallback((tone: ToastItem["tone"], message: string) => {
    const id = ++idRef.current;
    setItems((prev) => [...prev, { id, tone, message }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 4000);
  }, []);

  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-4 sm:translate-x-0"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto nm-toast rounded-lg border px-4 py-3 text-sm shadow-lg",
              t.tone === "success" &&
                "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
              t.tone === "error" &&
                "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200",
              t.tone === "info" &&
                "border-zinc-200 bg-white text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200",
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (ctx == null) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

// ── ProductCard ───────────────────────────────────────────────────────

export function ProductCard({
  href,
  image,
  name,
  price,
  originalPrice,
  discountPercent,
  subtitle,
  stockLabel,
  footer,
}: {
  href: string;
  image?: string | null;
  name: string;
  price?: string;
  originalPrice?: string;
  discountPercent?: number;
  subtitle?: string;
  stockLabel?: string;
  footer?: ReactNode;
}) {
  const parallax = useParallax(5, 1.04);
  return (
    <Link
      href={href}
      {...parallax}
      className="group flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white transition-all duration-300 hover:-translate-y-1 hover:border-zinc-400 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-600"
    >
      <div className="relative aspect-square overflow-hidden bg-zinc-100 dark:bg-zinc-900">
        {image != null ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            data-parallax
            src={image}
            alt={name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-zinc-400">
            Không có ảnh
          </div>
        )}
        {/* Metadata reveal — desktop hover only; content stays visible on mobile */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 right-0 translate-y-2 bg-gradient-to-t from-black/65 to-transparent px-3 pb-2 pt-6 text-xs font-medium text-white opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100"
        >
          Xem chi tiết →
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="line-clamp-2 text-sm font-medium text-zinc-900 group-hover:underline dark:text-zinc-100">
          {name}
        </p>
        {subtitle != null && <p className="text-xs text-zinc-500">{subtitle}</p>}
        {price != null && (
          <div className="mt-auto">
            <span className="text-sm font-semibold text-rose-600">{fmtPrice(price)}</span>
            {originalPrice != null && discountPercent != null && discountPercent > 0 && (
              <span className="ml-2 text-xs text-zinc-400 line-through">{fmtPrice(originalPrice)}</span>
            )}
          </div>
        )}
        {stockLabel != null && <p className="text-xs text-zinc-500">{stockLabel}</p>}
        {footer}
      </div>
    </Link>
  );
}
