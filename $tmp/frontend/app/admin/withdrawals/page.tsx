"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import {
  adminWithdrawalsApi,
  type WithdrawalRequest,
  type WithdrawalStatus,
} from "../../../lib/api";
import { errMsg, fmtDateTime, fmtPrice, WITHDRAWAL_STATUS_LABELS } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  Textarea,
  useToast,
} from "../../../components/ui";

const TONES: Record<string, "warning" | "info" | "error" | "success"> = {
  PENDING: "warning",
  APPROVED: "info",
  REJECTED: "error",
  COMPLETED: "success",
};
const LIMIT = 20;

type Action = "approve" | "reject" | "complete";

export default function AdminWithdrawalsPage() {
  const { push } = useToast();
  const [rows, setRows] = useState<WithdrawalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [status, setStatus] = useState<WithdrawalStatus | "">("");
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    adminWithdrawalsApi
      .list({ status: status === "" ? undefined : status, page, limit: LIMIT })
      .then((res) => {
        if (cancelled) return;
        setRows(res.data);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(errMsg(err, "Không tải được yêu cầu rút tiền."));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, status, reloadKey]);

  const runAction = async (row: WithdrawalRequest, action: Action) => {
    if (busyId != null) return;
    const note = noteById[row.id]?.trim() || undefined;
    setBusyId(row.id);
    try {
      const updated =
        action === "approve"
          ? await adminWithdrawalsApi.approve(row.id, note)
          : action === "reject"
            ? await adminWithdrawalsApi.reject(row.id, note)
            : await adminWithdrawalsApi.complete(row.id, note);
      setRows((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      setNoteById((prev) => ({ ...prev, [row.id]: "" }));
      push(
        "success",
        action === "approve"
          ? "Đã duyệt yêu cầu rút tiền."
          : action === "reject"
            ? "Đã từ chối yêu cầu rút tiền."
            : "Đã đánh dấu chuyển tiền hoàn tất.",
      );
      setReloadKey((v) => v + 1);
    } catch (err: unknown) {
      push("error", errMsg(err, "Không cập nhật được yêu cầu rút tiền."));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Yêu cầu rút tiền"
        description="Duyệt, từ chối và xác nhận hoàn tất yêu cầu rút tiền của seller."
      />

      <Card className="p-4">
        <div className="max-w-xs">
          <Select
            label="Lọc theo trạng thái"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as WithdrawalStatus | "");
              setPage(1);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(WITHDRAWAL_STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </Select>
        </div>
      </Card>

      {error != null && <Alert tone="error">{error}</Alert>}
      {loading && rows.length === 0 && <LoadingState label="Đang tải yêu cầu rút tiền..." />}
      {!loading && error != null && rows.length === 0 && (
        <ErrorState message={error} onRetry={() => setReloadKey((v) => v + 1)} />
      )}
      {!loading && error == null && rows.length === 0 && (
        <EmptyState
          title="Không có yêu cầu rút tiền"
          description={status === "" ? "Seller chưa gửi yêu cầu nào." : "Không có yêu cầu ở trạng thái đã chọn."}
          icon="💸"
        />
      )}

      {rows.length > 0 && (
        <>
          <div className="space-y-3">
            {rows.map((row) => (
              <Card key={row.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {row.shop?.name ?? row.shopId}
                    </p>
                    <p className="mt-0.5 text-xl font-bold text-rose-600">{fmtPrice(row.amount)}</p>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {row.bankName} · {row.accountNumber} · {row.accountName}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">Tạo lúc {fmtDateTime(row.createdAt)}</p>
                    {row.adminNote != null && row.adminNote !== "" && (
                      <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Ghi chú hiện tại: {row.adminNote}</p>
                    )}
                  </div>
                  <Badge tone={TONES[row.status] ?? "neutral"}>
                    {WITHDRAWAL_STATUS_LABELS[row.status] ?? row.status}
                  </Badge>
                </div>

                {(row.status === "PENDING" || row.status === "APPROVED") && (
                  <div className="mt-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                    <Textarea
                      label="Ghi chú admin (không bắt buộc)"
                      value={noteById[row.id] ?? ""}
                      onChange={(e) => setNoteById((prev) => ({ ...prev, [row.id]: e.target.value }))}
                      maxLength={2000}
                      className="min-h-16"
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      {row.status === "PENDING" && (
                        <>
                          <Button
                            size="sm"
                            variant="success"
                            loading={busyId === row.id}
                            disabled={busyId != null && busyId !== row.id}
                            onClick={() => void runAction(row, "approve")}
                          >
                            Duyệt
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyId != null}
                            onClick={() => void runAction(row, "reject")}
                          >
                            Từ chối
                          </Button>
                        </>
                      )}
                      {row.status === "APPROVED" && (
                        <Button
                          size="sm"
                          loading={busyId === row.id}
                          disabled={busyId != null && busyId !== row.id}
                          onClick={() => void runAction(row, "complete")}
                        >
                          Xác nhận đã chuyển tiền
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>
          <p className="text-center text-xs text-zinc-500">{total} yêu cầu</p>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="yêu cầu" />
        </>
      )}
    </div>
  );
}
