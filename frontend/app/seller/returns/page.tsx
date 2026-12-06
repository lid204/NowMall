"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useMemo, useState } from "react";
import { sellerReturnsApi, type ShopReturn } from "../../../lib/api";
import { errMsg, fmtDateTime } from "../../../lib/format";
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  ReturnStatusBadge,
  Skeleton,
  Tabs,
  useToast,
} from "../../../components/ui";

// Status của seller: REQUESTED (chờ duyệt) → APPROVED (đã duyệt, chờ khách gửi) →
// RETURNING (khách đã gửi, chờ shop xác nhận) → RETURNED/REFUNDED (xong).
// REJECTED / CANCELLED / RECEIVED / REFUNDING / COMPLETED chỉ đọc (path legacy).
type TabKey = "all" | "pending" | "processing" | "done" | "rejected";

const TAB_LABELS: Record<TabKey, string> = {
  all: "Tất cả",
  pending: "Yêu cầu mới",
  processing: "Đang xử lý",
  done: "Hoàn tất",
  rejected: "Từ chối / Hủy",
};

const TAB_ORDER: TabKey[] = ["all", "pending", "processing", "done", "rejected"];

// null = lấy toàn bộ từ API rồi lọc client-side (API chỉ lọc theo 1 status).
const TAB_TO_STATUSES: Record<TabKey, string[] | null> = {
  all: null,
  pending: ["REQUESTED", "PENDING"],
  processing: ["APPROVED", "RETURNING", "RECEIVED", "REFUNDING"],
  done: ["COMPLETED", "RETURNED", "REFUNDED"],
  rejected: ["REJECTED", "CANCELLED"],
};

const PAGE_SIZE = 10;
const GROUP_FETCH_LIMIT = 100;

type Action = "approve" | "reject" | "cancel" | "received" | "confirmReceived";

const ACTION_LABEL: Record<Action, string> = {
  approve: "Duyệt",
  reject: "Từ chối",
  cancel: "Hủy yêu cầu",
  received: "Xác nhận đã nhận hàng",
  confirmReceived: "Xác nhận đã nhận lại hàng",
};

export default function SellerReturnsPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<ShopReturn[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("all");
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<{ id: string; action: Action } | null>(null);
  const [rowsTotal, setRowsTotal] = useState(0);

  const statuses = TAB_TO_STATUSES[tab];

  useEffect(() => {
    setPage(1);
  }, [tab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        let data: ShopReturn[];
        let total: number;
        if (statuses == null) {
          // Tab "Tất cả": API phân trang trực tiếp.
          const res = await sellerReturnsApi.list({ page, limit: PAGE_SIZE });
          data = res.data;
          total = res.meta.total;
        } else if (statuses.length === 1) {
          // Tab khớp đúng 1 status → dùng filter của API.
          const res = await sellerReturnsApi.list({ status: statuses[0], page, limit: PAGE_SIZE });
          data = res.data;
          total = res.meta.total;
        } else {
          // Tab gộp nhiều status (API chỉ lọc theo 1 status) → tải 1 lần, lọc + phân trang client-side.
          const res = await sellerReturnsApi.list({ page: 1, limit: GROUP_FETCH_LIMIT });
          const filtered = res.data.filter((r) => statuses.includes(r.status));
          const start = (page - 1) * PAGE_SIZE;
          data = filtered.slice(start, start + PAGE_SIZE);
          total = filtered.length;
        }
        if (cancelled) return;
        setRows(data);
        setRowsTotal(total);
      } catch (err: unknown) {
        if (cancelled) return;
        setError(errMsg(err, "Không tải được yêu cầu trả hàng."));
        setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tab, statuses, page, refreshKey]);

  const tabItems = useMemo(() => TAB_ORDER.map((k) => ({ key: k, label: TAB_LABELS[k] })), []);

  const confirmMutate = async () => {
    if (pendingAction == null) return;
    const { id, action } = pendingAction;
    setBusyId(id);
    try {
      await sellerReturnsApi[action](id);
      push("success", `Đã cập nhật: ${ACTION_LABEL[action]}.`);
      setPendingAction(null);
      setRefreshKey((v) => v + 1);
    } catch (err: unknown) {
      push("error", errMsg(err, `Thao tác ${ACTION_LABEL[action]} thất bại.`));
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(rowsTotal / PAGE_SIZE));

  const itemSummary = (r: ShopReturn): string => {
    const items = r.items ?? [];
    if (items.length === 0) return "";
    return items.map((i) => `${i.orderItem?.productName ?? i.orderItemId} × ${i.quantity}`).join("; ");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trả hàng"
        description="Duyệt yêu cầu trả hàng của khách, xác nhận đã nhận hàng để chuyển sang bước hoàn tiền."
      />

      <Tabs items={tabItems} active={tab} onChange={(k) => setTab(k as TabKey)} />

      {error != null && <ErrorState message={error} onRetry={() => setRefreshKey((v) => v + 1)} />}

      {loading && rows == null && (
        <>
          <LoadingState label="Đang tải yêu cầu trả hàng..." />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </>
      )}

      {!loading && rows != null && rows.length === 0 && error == null && (
        <EmptyState
          title={tab === "all" ? "Chưa có yêu cầu trả hàng nào" : `Không có yêu cầu ${TAB_LABELS[tab].toLowerCase()}`}
          description="Yêu cầu trả hàng từ khách của shop sẽ xuất hiện tại đây."
          icon="↩️"
        />
      )}

      {rows != null && rows.length > 0 && (
        <>
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {r.order?.orderCode ?? r.orderId}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">
                        Khách: {r.user?.fullName ?? r.userId} · {fmtDateTime(r.createdAt)}
                      </p>
                      <p className="mt-2 text-xs text-zinc-500">
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">Lý do:</span> {r.reason}
                      </p>
                      {itemSummary(r) !== "" && (
                        <p className="mt-0.5 text-xs text-zinc-500">{itemSummary(r)}</p>
                      )}
                      {r.status === "RETURNING" && r.returnTrackingCode != null && (
                        <p className="mt-1 text-xs text-zinc-500">
                          Vận đơn trả: <span className="font-mono">{r.returnCarrierName ?? "?"}</span> ·{" "}
                          <span className="font-mono">{r.returnTrackingCode}</span>
                        </p>
                      )}
                      {r.refund != null && (
                        <p className="mt-1 text-xs text-zinc-500">
                          Hoàn tiền: {r.refund.status} · {r.refund.amount} ₫
                        </p>
                      )}
                    </div>
                    <ReturnStatusBadge status={r.status} />
                  </div>

                  {(r.status === "REQUESTED" ||
                    (r.status as string) === "PENDING" ||
                    r.status === "APPROVED" ||
                    r.status === "RETURNING") && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-900">
                      {(r.status === "REQUESTED" || (r.status as string) === "PENDING") && (
                        <>
                          <Button
                            variant="success"
                            size="sm"
                            loading={busyId === r.id && pendingAction?.action === "approve"}
                            onClick={() => setPendingAction({ id: r.id, action: "approve" })}
                          >
                            Duyệt
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            loading={busyId === r.id && pendingAction?.action === "reject"}
                            onClick={() => setPendingAction({ id: r.id, action: "reject" })}
                          >
                            Từ chối
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            loading={busyId === r.id && pendingAction?.action === "cancel"}
                            onClick={() => setPendingAction({ id: r.id, action: "cancel" })}
                          >
                            Hủy yêu cầu
                          </Button>
                        </>
                      )}
                      {r.status === "APPROVED" && (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={busyId === r.id && pendingAction?.action === "received"}
                            onClick={() => setPendingAction({ id: r.id, action: "received" })}
                          >
                            Đã nhận hàng trả
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            loading={busyId === r.id && pendingAction?.action === "cancel"}
                            onClick={() => setPendingAction({ id: r.id, action: "cancel" })}
                          >
                            Hủy yêu cầu
                          </Button>
                        </>
                      )}
                      {r.status === "RETURNING" && (
                        <Button
                          variant="success"
                          size="sm"
                          loading={busyId === r.id && pendingAction?.action === "confirmReceived"}
                          onClick={() => setPendingAction({ id: r.id, action: "confirmReceived" })}
                        >
                          Xác nhận đã nhận lại hàng
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>

          <Pagination page={page} totalPages={totalPages} total={rowsTotal} onChange={setPage} unitLabel="yêu cầu" />
        </>
      )}

      <ConfirmDialog
        open={pendingAction != null}
        title={pendingAction != null ? `Xác nhận: ${ACTION_LABEL[pendingAction.action]}` : "Xác nhận"}
        message={
          pendingAction?.action === "approve"
            ? "Sau khi duyệt, khách sẽ gửi trả hàng cho shop. Tiếp tục?"
            : pendingAction?.action === "reject"
              ? "Yêu cầu trả hàng sẽ bị từ chối và khách sẽ được thông báo. Tiếp tục?"
              : pendingAction?.action === "cancel"
                ? "Shop sẽ hủy yêu cầu trả hàng và khách sẽ được thông báo. Tiếp tục?"
                : pendingAction?.action === "confirmReceived"
                ? "Xác nhận đã nhận lại hàng — hệ thống sẽ hoàn tiền cho khách và trừ số tiền tạm giữ của shop. Tiếp tục?"
                : "Xác nhận đã nhận lại hàng trả — yêu cầu sẽ chuyển sang bước hoàn tiền. Tiếp tục?"
        }
        confirmLabel={pendingAction != null ? ACTION_LABEL[pendingAction.action] : "Xác nhận"}
        danger={pendingAction?.action === "reject" || pendingAction?.action === "cancel"}
        loading={busyId != null}
        onConfirm={() => void confirmMutate()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
