"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  sellerWalletApi,
  type SellerWallet,
  type WithdrawalRequest,
  type WithdrawalStatus,
} from "../../../lib/api";
import { errMsg, fmtDateTime, fmtPrice, WITHDRAWAL_STATUS_LABELS } from "../../../lib/format";
import { FinancePasswordGate } from "../../../components/finance-password-gate";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  StatCard,
  useToast,
} from "../../../components/ui";

const WITHDRAWAL_TONES: Record<string, "warning" | "info" | "error" | "success"> = {
  PENDING: "warning",
  APPROVED: "info",
  REJECTED: "error",
  COMPLETED: "success",
};

const LIMIT = 10;

function SellerWalletContent() {
  const { push } = useToast();
  const [wallet, setWallet] = useState<SellerWallet | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState<string | null>(null);

  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [statusFilter, setStatusFilter] = useState<WithdrawalStatus | "">("");
  const [reloadKey, setReloadKey] = useState(0);

  const [amount, setAmount] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadWallet = useCallback(async () => {
    setWalletLoading(true);
    try {
      const w = await sellerWalletApi.get();
      setWallet(w);
      setWalletError(null);
    } catch (err: unknown) {
      setWalletError(errMsg(err, "Không tải được ví."));
    } finally {
      setWalletLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setWalletLoading(true);
    sellerWalletApi
      .get()
      .then((w) => {
        if (cancelled) return;
        setWallet(w);
        setWalletError(null);
        setWalletLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setWalletError(errMsg(err, "Không tải được ví."));
        setWalletLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;
    setListLoading(true);
    sellerWalletApi
      .withdrawals({ status: statusFilter === "" ? undefined : statusFilter, page, limit: LIMIT })
      .then((res) => {
        if (cancelled) return;
        setWithdrawals(res.data);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
        setListError(null);
        setListLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setListError(errMsg(err, "Không tải được danh sách yêu cầu rút tiền."));
        setListLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, statusFilter, reloadKey]);

  const balance = wallet == null ? null : Number(wallet.balance);
  const canSubmit: boolean =
    !submitting &&
    amount.trim() !== "" &&
    Number(amount) > 0 &&
    (balance == null || Number.isNaN(balance) || Number(amount) <= balance) &&
    bankName.trim() !== "" &&
    accountNumber.trim() !== "" &&
    accountName.trim() !== "";

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const amountValue = Number(amount);
    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      setFormError("Số tiền rút phải lớn hơn 0.");
      return;
    }
    if (balance != null && !Number.isNaN(balance) && amountValue > balance) {
      setFormError("Số dư ví không đủ.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await sellerWalletApi.createWithdrawal({
        amount: amountValue,
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim(),
      });
      push("success", "Đã gửi yêu cầu rút tiền.");
      setAmount("");
      setBankName("");
      setAccountNumber("");
      setAccountName("");
      setPage(1);
      setReloadKey((v) => v + 1);
    } catch (err: unknown) {
      setFormError(errMsg(err, "Không tạo được yêu cầu rút tiền."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ví bán hàng"
        description="Số dư khả dụng, số tiền đang giữ và yêu cầu rút tiền — số liệu thực từ API."
      />

      {walletLoading && wallet == null && <LoadingState label="Đang tải ví..." />}
      {walletError != null && <ErrorState message={walletError} onRetry={() => void loadWallet()} />}
      {wallet != null && (
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Số dư khả dụng" value={fmtPrice(wallet.balance)} accent="success" sub="Có thể rút" />
          <StatCard
            label="Đang giam (escrow)"
            value={fmtPrice(wallet.holdBalance)}
            accent="info"
            sub="Tiền theo đơn chưa hoàn tất — tự chuyển vào Số dư khi đơn Hoàn tất"
          />
          <StatCard
            label="Đang chờ rút tiền"
            value={fmtPrice(wallet.pendingBalance)}
            accent="warning"
            sub="Yêu cầu rút đang chờ admin duyệt"
          />
        </div>
      )}

      <Card className="p-4">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tạo yêu cầu rút tiền</h2>
        <p className="mt-1 text-xs text-zinc-500">
          Số tiền sẽ chuyển từ số dư khả dụng sang số dư đang giữ cho đến khi admin duyệt và hoàn tất.
        </p>
        <form onSubmit={onSubmit} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Số tiền (₫)"
            type="number"
            min={0.01}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Input
            label="Ngân hàng"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            maxLength={100}
            required
          />
          <Input
            label="Số tài khoản"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            maxLength={50}
            required
          />
          <Input
            label="Tên tài khoản"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            maxLength={100}
            required
          />
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
            <Button type="submit" loading={submitting} disabled={!canSubmit}>
              Gửi yêu cầu rút tiền
            </Button>
            {balance != null && !Number.isNaN(balance) && amount.trim() !== "" && Number(amount) > balance && (
              <span className="text-xs text-rose-600">Số tiền vượt quá số dư khả dụng.</span>
            )}
          </div>
          {formError != null && <div className="sm:col-span-2 lg:col-span-4"><Alert tone="error">{formError}</Alert></div>}
        </form>
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Yêu cầu rút tiền</h2>
          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as WithdrawalStatus | "");
              setPage(1);
            }}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="">Tất cả trạng thái</option>
            {Object.entries(WITHDRAWAL_STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </div>

        {listLoading && withdrawals.length === 0 && <div className="mt-3"><LoadingState label="Đang tải yêu cầu..." /></div>}
        {listError != null && <div className="mt-3"><ErrorState message={listError} onRetry={() => setReloadKey((v) => v + 1)} /></div>}
        {!listLoading && listError == null && withdrawals.length === 0 && (
          <div className="mt-3">
            <EmptyState title="Chưa có yêu cầu rút tiền" description="Gửi yêu cầu rút tiền đầu tiên ở biểu mẫu phía trên." icon="💸" />
          </div>
        )}
        {withdrawals.length > 0 && (
          <>
            <div className="mt-3 space-y-3">
              {withdrawals.map((wd) => (
                <div
                  key={wd.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100">{fmtPrice(wd.amount)}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {wd.bankName} · {wd.accountNumber} · {wd.accountName}
                    </p>
                    <p className="text-xs text-zinc-400">{fmtDateTime(wd.createdAt)}</p>
                    {wd.adminNote != null && wd.adminNote !== "" && (
                      <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Ghi chú admin: {wd.adminNote}</p>
                    )}
                  </div>
                  <Badge tone={WITHDRAWAL_TONES[wd.status] ?? "neutral"}>
                    {WITHDRAWAL_STATUS_LABELS[wd.status] ?? wd.status}
                  </Badge>
                </div>
              ))}
            </div>
            <div className="mt-3 text-center text-xs text-zinc-500">{total} yêu cầu</div>
            <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} unitLabel="yêu cầu" />
          </>
        )}
      </Card>
    </div>
  );
}

export default function SellerWalletPage() {
  return (
    <FinancePasswordGate>
      <SellerWalletContent />
    </FinancePasswordGate>
  );
}
