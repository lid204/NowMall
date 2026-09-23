"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { paymentsApi, type Payment } from "../../../lib/api";

function errMsg(err: unknown, fallback: string): string {
  return err != null && typeof err === "object" && "message" in err
    ? String((err as { message: unknown }).message)
    : fallback;
}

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
    return <div className="p-8 text-center text-sm text-zinc-500">Đang xác minh thanh toán...</div>;
  }

  // Source of truth is the backend-verified payment status — never the frontend query.
  if (error != null || payment == null) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <h1 className="text-xl font-semibold">Thanh toán thất bại/không xác minh</h1>
        <p className="mt-2 text-sm text-rose-600">{error ?? "Không xác minh được thanh toán."}</p>
        <div className="mt-4 flex justify-center gap-3 text-sm">
          <Link href="/cart" className="underline">
            Về giỏ hàng
          </Link>
          <Link href="/products" className="underline">
            Tiếp tục mua sắm
          </Link>
        </div>
      </div>
    );
  }

  const ok = payment.status === "SUCCESS";
  return (
    <div className="mx-auto max-w-md p-6 text-center">
      <h1 className={`text-xl font-semibold ${ok ? "text-emerald-600" : "text-rose-600"}`}>
        {ok ? "Thanh toán thành công" : `Thanh toán: ${payment.status}`}
      </h1>
      <p className="mt-2 text-sm text-zinc-500">
        Mã giao dịch: <span className="font-mono">{payment.vnpTxnRef}</span>
        {responseCode != null && <span> · Mã VNPAY: {responseCode}</span>}
      </p>
      <div className="mt-4 flex justify-center gap-3 text-sm">
        <Link href="/products" className="underline">
          Tiếp tục mua sắm
        </Link>
        <Link href="/cart" className="underline">
          Về giỏ hàng
        </Link>
      </div>
    </div>
  );
}

export default function PaymentResultPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>}>
      <ResultInner />
    </Suspense>
  );
}
