"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { returnsApi, type ShopReturn } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";
import {
  RETURN_STATUS_LABELS,
  errMsg,
  fmtDateTime,
  fmtPrice,
  statusLabel,
} from "../../../lib/format";
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Input,
  LinkButton,
  LoadingState,
  PageHeader,
  RefundStatusBadge,
  ReturnStatusBadge,
  Skeleton,
} from "../../../components/ui";

export default function ReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [ret, setRet] = useState<ShopReturn | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [carrierName, setCarrierName] = useState("");
  const [trackingCode, setTrackingCode] = useState("");
  const [shipmentMsg, setShipmentMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void returnsApi
      .get(id)
      .then((r) => {
        if (!cancelled) {
          setRet(r);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Không tải được yêu cầu trả hàng"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router, id]);

  const handleCancel = async () => {
    setConfirmCancel(false);
    setBusy(true);
    setError(null);
    try {
      const updated = await returnsApi.cancel(id);
      setRet(updated);
    } catch (err: unknown) {
      setError(errMsg(err, "Hủy yêu cầu thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const handleShipment = async () => {
    if (carrierName.trim().length === 0 || trackingCode.trim().length === 0) {
      setShipmentMsg("Vui lòng nhập đơn vị vận chuyển và mã vận đơn.");
      return;
    }
    setBusy(true);
    setShipmentMsg(null);
    try {
      const updated = await returnsApi.submitShipment(id, {
        carrierName: carrierName.trim(),
        trackingCode: trackingCode.trim(),
      });
      setRet(updated);
      setShipmentMsg("Đã gửi thông tin vận đơn. Shop sẽ xác nhận khi nhận lại hàng.");
    } catch (err: unknown) {
      setShipmentMsg(errMsg(err, "Gửi thông tin vận đơn thất bại"));
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải yêu cầu trả hàng..." />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (user == null) return null;
  if (error != null && ret == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center">
          <Link href="/returns/me" className="text-sm underline hover:text-zinc-900">
            ← Quay lại danh sách trả hàng
          </Link>
        </div>
      </div>
    );
  }
  if (ret == null) return null;

  const canCancel = ret.status === "REQUESTED";
  const nonEmpty = (value: string | null | undefined) => {
    const trimmed = value?.trim() ?? "";
    return trimmed === "" ? null : trimmed;
  };
  // Approval snapshots are immutable and preferred. Legacy rows whose snapshot
  // is empty fall back to the canonical shop destination resolved by backend.
  const returnAddress = nonEmpty(ret.returnAddressSnapshot?.address) ?? nonEmpty(ret.shop?.address);
  const returnPhone = nonEmpty(ret.returnAddressSnapshot?.phone) ?? nonEmpty(ret.shop?.phone);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <PageHeader
        back={{ href: "/returns/me", label: "Trả hàng của tôi" }}
        title={`Yêu cầu trả hàng`}
        description={`Đơn ${ret.order?.orderCode ?? ret.orderId} · Shop ${ret.shop?.name ?? ""} · Tạo ${fmtDateTime(ret.createdAt)}`}
        actions={<ReturnStatusBadge status={ret.status} />}
      />

      {error != null && <Alert tone="error">{error}</Alert>}

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Thông tin yêu cầu</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-zinc-500">Trạng thái</dt>
            <dd>
              <span className="font-medium">{statusLabel(RETURN_STATUS_LABELS, ret.status)}</span>
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-zinc-500">Lý do</dt>
            <dd className="text-right">{ret.reason || "—"}</dd>
          </div>
          {ret.adminNote != null && ret.adminNote !== "" && (
            <div className="flex justify-between gap-3">
              <dt className="text-zinc-500">Ghi chú xử lý</dt>
              <dd className="text-right">{ret.adminNote}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-zinc-500">Đơn hàng gốc</dt>
            <dd>
              <Link href={`/orders/${ret.orderId}`} className="font-mono underline hover:underline">
                {ret.order?.orderCode ?? ret.orderId}
              </Link>
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Sản phẩm trả</h2>
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-900">
          {(ret.items ?? []).map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-zinc-900 dark:text-zinc-100">
                  {item.orderItem?.productName ?? item.orderItemId}
                </p>
                <p className="text-xs text-zinc-500">
                  Số lượng: {item.quantity}
                  {item.reason != null && item.reason !== "" ? ` · Lý do: ${item.reason}` : ""}
                </p>
                {item.reasonNote != null && item.reasonNote !== "" && (
                  <p className="mt-0.5 text-xs text-zinc-500">Ghi chú: {item.reasonNote}</p>
                )}
              </div>
              <p className="shrink-0 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                {item.orderItem != null ? fmtPrice(Number(item.orderItem.unitPrice) * item.quantity) : ""}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      {ret.evidenceUrls != null && ret.evidenceUrls.length > 0 && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Minh chứng</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {ret.evidenceUrls.map((url, index) => (
              <li key={`${url}-${index}`}>
                <a href={url} target="_blank" rel="noreferrer" className="break-all text-blue-600 underline">
                  Minh chứng {index + 1}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(ret.status === "APPROVED" || ret.status === "RETURNING") && (
        <Card className="border-amber-200 bg-amber-50/60 p-4 dark:border-amber-800 dark:bg-amber-950/30">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Gửi hàng về shop</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-zinc-500">Địa chỉ nhận hàng trả</dt>
              <dd className="mt-0.5 font-medium">
                {returnAddress ??
                  "Shop chưa cung cấp địa chỉ nhận hàng trả. Vui lòng liên hệ shop trước khi gửi."}
              </dd>
            </div>
            {returnPhone != null && (
              <div>
                <dt className="text-xs text-zinc-500">Số điện thoại nhận hàng</dt>
                <dd>{returnPhone}</dd>
              </div>
            )}
          </dl>
          <Alert tone="info" className="mt-3">
            Đóng gói chắc chắn, giữ nguyên phụ kiện/tem nhãn nếu có và quay video quá trình đóng gói. Không gửi hàng thu tiền.
          </Alert>

          {ret.status === "APPROVED" && returnAddress == null ? (
            <Alert tone="error" className="mt-4">
              Chưa có địa chỉ nhận hàng trả hợp lệ nên không thể gửi hàng. Vui lòng liên hệ shop để được hướng dẫn.
            </Alert>
          ) : ret.status === "APPROVED" ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Input
                label="Đơn vị vận chuyển"
                value={carrierName}
                maxLength={100}
                onChange={(e) => setCarrierName(e.target.value)}
                placeholder="Ví dụ: GHTK, Viettel Post"
              />
              <Input
                label="Mã vận đơn"
                value={trackingCode}
                maxLength={100}
                onChange={(e) => setTrackingCode(e.target.value)}
                placeholder="Nhập mã theo dõi"
              />
              <div className="sm:col-span-2">
                <Button loading={busy} onClick={() => void handleShipment()}>
                  Xác nhận đã gửi hàng
                </Button>
              </div>
            </div>
          ) : (
            <dl className="mt-4 space-y-2 rounded-lg bg-white/70 p-3 text-sm dark:bg-zinc-950/40">
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Đơn vị vận chuyển</dt>
                <dd className="font-medium">{ret.returnCarrierName ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Mã vận đơn</dt>
                <dd className="font-mono font-medium">{ret.returnTrackingCode ?? "—"}</dd>
              </div>
            </dl>
          )}
          {shipmentMsg != null && (
            <Alert tone={shipmentMsg.startsWith("Đã") ? "success" : "error"} className="mt-3">
              {shipmentMsg}
            </Alert>
          )}
        </Card>
      )}

      {ret.refund != null && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Hoàn tiền</h2>
              <p className="mt-1 text-xs text-zinc-500">Nguồn hoàn tiền: giao dịch thanh toán VNPAY ban đầu.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-600">{fmtPrice(ret.refund.amount)}</span>
              <RefundStatusBadge status={ret.refund.status} />
            </div>
          </div>
        </Card>
      )}

      {(ret.history ?? []).length > 0 && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Lịch sử trạng thái</h2>
          <ol className="mt-3 space-y-3 border-l border-zinc-200 pl-4 dark:border-zinc-800">
            {(ret.history ?? []).map((h) => (
              <li key={h.id} className="relative text-sm">
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-zinc-400"
                />
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  {h.fromStatus != null
                    ? `${statusLabel(RETURN_STATUS_LABELS, h.fromStatus)} → ${statusLabel(RETURN_STATUS_LABELS, h.toStatus)}`
                    : `Tạo yêu cầu · ${statusLabel(RETURN_STATUS_LABELS, h.toStatus)}`}
                </span>
                <span className="ml-2 text-xs text-zinc-500">{fmtDateTime(h.createdAt)}</span>
                {h.note != null && h.note !== "" && (
                  <p className="text-xs text-zinc-500">{h.note}</p>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <LinkButton href="/orders" variant="outline" size="sm">
          Xem đơn hàng
        </LinkButton>
        {canCancel && (
          <Button variant="danger" size="sm" disabled={busy} onClick={() => setConfirmCancel(true)}>
            Hủy yêu cầu
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="Hủy yêu cầu trả hàng?"
        message="Bạn có chắc muốn hủy yêu cầu này? Hành động không thể hoàn tác."
        confirmLabel="Hủy yêu cầu"
        danger
        loading={busy}
        onConfirm={() => void handleCancel()}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
}
