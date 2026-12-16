"use client";

import { useState, type ReactNode } from "react";
import type { ProductDiscountInput } from "../lib/api";
import { localDateTimeInputToIso, toLocalDateTimeInputValue } from "../lib/date-input";
import { fmtDateTime, fmtPrice } from "../lib/format";
import { Alert, Badge, Button, Input, Modal, cn } from "./ui";

type Pricing = {
  price: string;
  finalPrice: string;
  discountPercent: number;
  discountEndsAt: string | null;
};

export function hasActiveDiscount(pricing: Pricing): boolean {
  if (pricing.discountPercent <= 0) return false;
  if (pricing.discountEndsAt == null) return true;
  const endsAt = Date.parse(pricing.discountEndsAt);
  return Number.isNaN(endsAt) || endsAt > Date.now();
}

export function ProductPrice({
  product,
  size = "md",
  className,
  showEndsAt = false,
}: {
  product: Pricing;
  size?: "sm" | "md" | "lg";
  className?: string;
  showEndsAt?: boolean;
}) {
  const discounted = hasActiveDiscount(product);
  const finalClass = size === "lg" ? "text-3xl" : size === "sm" ? "text-sm" : "text-base";
  return (
    <div className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-1", className)}>
      <span className={cn("font-bold text-rose-600", finalClass)}>{fmtPrice(product.finalPrice)}</span>
      {discounted && (
        <>
          <span className="text-xs text-zinc-400 line-through">{fmtPrice(product.price)}</span>
          <Badge tone="error" className="px-1.5 py-0 text-[10px]">-{product.discountPercent}%</Badge>
        </>
      )}
      {showEndsAt && discounted && product.discountEndsAt != null && (
        <span className="basis-full text-xs font-normal text-zinc-500">Kết thúc {fmtDateTime(product.discountEndsAt)}</span>
      )}
    </div>
  );
}

export function DiscountEditor({
  title,
  description,
  initial,
  onClose,
  onSubmit,
  onClear,
}: {
  title: string;
  description?: ReactNode;
  initial?: Pick<Pricing, "discountPercent" | "discountEndsAt">;
  onClose: () => void;
  onSubmit: (input: ProductDiscountInput) => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const [percent, setPercent] = useState(initial?.discountPercent ? String(initial.discountPercent) : "");
  const [endsAt, setEndsAt] = useState(toLocalDateTimeInputValue(initial?.discountEndsAt));
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<"save" | "clear" | null>(null);

  const save = async () => {
    const value = Number(percent);
    if (!Number.isInteger(value) || value < 1 || value > 90) {
      setError("Phần trăm giảm phải là số nguyên từ 1 đến 90.");
      return;
    }
    let discountEndsAt: string | null = null;
    if (endsAt !== "") {
      try {
        discountEndsAt = localDateTimeInputToIso(endsAt);
      } catch {
        setError("Thời gian kết thúc không hợp lệ.");
        return;
      }
      if (new Date(discountEndsAt).getTime() <= Date.now()) {
        setError("Thời gian kết thúc phải ở tương lai.");
        return;
      }
    }
    setError(null);
    setAction("save");
    try {
      await onSubmit({ discountPercent: value, discountEndsAt });
    } catch {
      // The caller surfaces the API error and keeps this dialog open.
    } finally {
      setAction(null);
    }
  };

  const clear = async () => {
    setError(null);
    setAction("clear");
    try {
      await onClear();
    } catch {
      // The caller surfaces the API error and keeps this dialog open.
    } finally {
      setAction(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={() => void clear()} loading={action === "clear"} disabled={action === "save"} className="mr-auto text-rose-600">
            Gỡ giảm giá
          </Button>
          <Button variant="outline" size="sm" onClick={onClose} disabled={action != null}>Hủy</Button>
          <Button size="sm" onClick={() => void save()} loading={action === "save"} disabled={action === "clear"}>Áp dụng</Button>
        </>
      }
    >
      <div className="space-y-4">
        {description != null && <div className="rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">{description}</div>}
        {error != null && <Alert tone="error">{error}</Alert>}
        <Input
          label="Phần trăm giảm"
          type="number"
          min={1}
          max={90}
          step={1}
          value={percent}
          onChange={(event) => setPercent(event.target.value)}
          placeholder="Ví dụ: 15"
        />
        <Input
          label="Kết thúc (tùy chọn)"
          type="datetime-local"
          value={endsAt}
          onChange={(event) => setEndsAt(event.target.value)}
          hint="Để trống nếu chương trình không có thời hạn. Thời gian được hiểu theo múi giờ trên thiết bị này."
        />
      </div>
    </Modal>
  );
}
