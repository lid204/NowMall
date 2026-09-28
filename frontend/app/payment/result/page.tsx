"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { paymentsApi, type Payment } from "../../../lib/api";
import { errMsg } from "../../../lib/format";
import { Alert, Card, ErrorState, LinkButton, LoadingState } from "../../../components/ui";

function ResultInner() {
  const search = useSearchParams();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const responseCode = search.get("vnp_ResponseCode");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const query: Record<string, string | string[] | undefined> = {};
    search.forEach((value, key) => {
      query[key] = value;
    });
    void paymentsApi
      .vnpayReturn(query)
      .then((p) => {
        if (!cancelled) {
          setPayment(p);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Xác minh thanh toán thất bại"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [search]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <LoadingState label="Đang xác minh thanh toán VNPAY..." />
      </div>
    );
  }

  // Source of truth is the backend-verified payment status — never the frontend query.
  if (error != null || payment == null) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:px-6">
        <ErrorState message={error ?? "Không xác minh được thanh toán."} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center text-sm">
          <Link href="/cart" className="underline hover:text-zinc-900">
            ← Về giỏ hàng
          </Link>
          <span className="mx-2 text-zinc-300">·</span>
          <Link href="/products" className="underline hover:text-zinc-900">
            Tiếp tục mua sắm
          </Link>
        </div>
      </div>
    );
  }

  const ok = payment.status === "SUCCESS";
  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:px-6">
      <Card className={`p-6 text-center ${ok ? "border-emerald-200 dark:border-emerald-900" : "border-zinc-200 dark:border-zinc-800"}`}>
        <p className={`text-3xl ${ok ? "text-emerald-600" : "text-rose-600"}`} aria-hidden="true">
          {ok ? "✓" : "✕"}
        </p>
        <h1 className={`mt-2 text-xl font-semibold ${ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600"}`}>
          {ok ? "Thanh toán thành công" : `Thanh toán: ${payment.status}`}
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          Mã giao dịch: <span className="font-mono font-medium text-zinc-700 dark:text-zinc-300">{payment.vnpTxnRef}</span>
          {responseCode != null && <span> · Mã VNPAY: {responseCode}</span>}
        </p>
        <Alert tone={ok ? "success" : "error"} className="mt-4 text-left">
          {ok ? (
            <>
              <p className="font-medium">Đơn hàng của bạn đã được ghi nhận.</p>
              <p className="text-xs">Bạn sẽ nhận được cập nhật qua trạng thái đơn hàng. Xem ngay ở trang Đơn hàng.</p>
            </>
          ) : (
            <p className="text-sm">
              Giao dịch chưa hoàn tất. Nếu tiền đã trừ, hệ thống sẽ đối soát và hoàn lại theo quy trình của VNPAY.
            </p>
          )}
        </Alert>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <LinkButton href="/orders" size="md">
            Xem đơn hàng
          </LinkButton>
          <LinkButton href="/products" variant="outline" size="md">
            Tiếp tục mua sắm
          </LinkButton>
          <LinkButton href="/cart" variant="ghost" size="md">
            Về giỏ hàng
          </LinkButton>
        </div>
      </Card>
    </div>
  );
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl p-8 text-center text-sm text-zinc-500">Đang tải...</div>}>
      <ResultInner />
    </Suspense>
  );
}
