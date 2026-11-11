// Shared formatting + status label helpers (UI-only, no business logic).

export function fmtPrice(price: string | number): string {
  const n = Number(price);
  if (Number.isNaN(n)) return String(price);
  return n.toLocaleString("vi-VN") + " ₫";
}

export function fmtNumber(n: number | string): string {
  const v = Number(n);
  if (Number.isNaN(v)) return String(n);
  return v.toLocaleString("vi-VN");
}

export function fmtDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString("vi-VN");
  } catch {
    return dateStr;
  }
}

export function fmtDateTime(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString("vi-VN");
  } catch {
    return dateStr;
  }
}

export function errMsg(err: unknown, fallback: string): string {
  if (err != null && typeof err === "object" && "message" in err) {
    const m = String((err as { message: unknown }).message);
    if (m && m !== "undefined") return m;
  }
  return fallback;
}

// ── Status → Vietnamese labels ────────────────────────────────────────

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PREPARING: "Chờ xử lý",
  PACKED: "Đã đóng gói",
  SHIPPING: "Đang giao",
  ARRIVED: "Đã đến nơi",
  DELIVERED: "Đã giao",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};

export const RETURN_STATUS_LABELS: Record<string, string> = {
  REQUESTED: "Yêu cầu mới",
  PENDING: "Yêu cầu mới",
  APPROVED: "Đã duyệt",
  RETURNING: "Đang trả hàng",
  RETURNED: "Shop đã nhận hàng",
  REFUNDED: "Đã hoàn tiền",
  REJECTED: "Bị từ chối",
  CANCELLED: "Đã hủy",
  RECEIVED: "Đã nhận hàng trả",
  REFUNDING: "Đang hoàn tiền",
  COMPLETED: "Hoàn tất",
};

export const REFUND_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ xử lý",
  PROCESSING: "Đang xử lý",
  COMPLETED: "Đã hoàn tiền",
  FAILED: "Thất bại",
  CANCELLED: "Đã hủy",
};

export const PRODUCT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Nháp",
  ACTIVE: "Đang bán",
  INACTIVE: "Tạm tắt",
};

export const WITHDRAWAL_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Đã từ chối",
  COMPLETED: "Đã hoàn tất",
};

export const SHOP_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ duyệt",
  ACTIVE: "Hoạt động",
  SUSPENDED: "Tạm khóa",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: "Chờ thanh toán",
  SUCCESS: "Thành công",
  FAILED: "Thất bại",
  CANCELLED: "Đã hủy",
};

export const LIVESTREAM_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: "Đã lên lịch",
  LIVE: "Đang phát",
  ENDED: "Đã kết thúc",
};

export function statusLabel(map: Record<string, string>, status: string): string {
  return map[status] ?? status;
}
