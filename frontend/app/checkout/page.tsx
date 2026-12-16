"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { addressesApi, checkoutApi, paymentsApi, type CheckoutSummary, type UserAddress } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { errMsg, fmtPrice } from "../../lib/format";
import { Alert, Button, Card, EmptyState, ErrorState, Input, LoadingState } from "../../components/ui";

function MoneyRow({
  label,
  value,
  tone = "neutral",
  emphasized = false,
}: {
  label: string;
  value: string;
  tone?: "neutral" | "success" | "danger";
  emphasized?: boolean;
}) {
  const cls =
    tone === "success"
      ? "text-emerald-600"
      : tone === "danger"
        ? "text-rose-600"
        : emphasized
          ? "text-zinc-900 dark:text-zinc-50"
          : "text-zinc-600 dark:text-zinc-400";
  return (
    <div className="flex items-center justify-between gap-2 py-2 text-sm">
      <span className={cls}>{label}</span>
      <span className={emphasized ? `text-lg font-bold ${cls}` : `font-medium ${cls}`}>{value}</span>
    </div>
  );
}

function isZero(str?: string): boolean {
  if (str == null) return true;
  const n = Number(str);
  return Number.isNaN(n) || n === 0;
}

function isCheckoutSummary(value: unknown): value is CheckoutSummary {
  if (value == null || typeof value !== "object") return false;
  const summary = value as Partial<CheckoutSummary>;
  return (
    Array.isArray(summary.items) &&
    Array.isArray(summary.shops) &&
    typeof summary.total === "string" &&
    typeof summary.subtotal === "string" &&
    typeof summary.itemCount === "number"
  );
}

const EMPTY_ADDRESS_FORM = {
  receiverName: "",
  phoneNumber: "",
  province: "",
  district: "",
  ward: "",
  streetAddress: "",
};

export default function CheckoutPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [summary, setSummary] = useState<CheckoutSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const payingRef = useRef(false);

  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [addressesError, setAddressesError] = useState<string | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS_FORM);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressFormError, setAddressFormError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void checkoutApi
      .prepare()
      .then((s) => {
        if (cancelled) return;
        if (!isCheckoutSummary(s)) {
          setError("Máy chủ trả về dữ liệu thanh toán không hợp lệ.");
          setLoading(false);
          return;
        }
        setSummary(s);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(errMsg(err, "Lỗi chuẩn bị thanh toán"));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, router]);

  // Sổ địa chỉ: tự chọn địa chỉ mặc định, nếu không có thì chọn địa chỉ đầu tiên.
  useEffect(() => {
    if (authLoading) return;
    if (user == null) return;
    let cancelled = false;
    setAddressesLoading(true);
    void addressesApi
      .list()
      .then((list) => {
        if (cancelled) return;
        const rows = Array.isArray(list) ? list : [];
        setAddresses(rows);
        setSelectedAddressId((prev) => {
          if (prev != null && rows.some((a) => a.id === prev)) return prev;
          const def = rows.find((a) => a.isDefault);
          return def?.id ?? rows[0]?.id ?? null;
        });
        setAddressesError(null);
        setAddressesLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setAddresses([]);
        setAddressesError(errMsg(err, "Không tải được danh sách địa chỉ"));
        setAddressesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId) ?? null;

  const saveAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (savingAddress) return;
    const form = addressForm;
    if (
      form.receiverName.trim() === "" ||
      form.phoneNumber.trim() === "" ||
      form.province.trim() === "" ||
      form.district.trim() === "" ||
      form.ward.trim() === "" ||
      form.streetAddress.trim() === ""
    ) {
      setAddressFormError("Vui lòng nhập đầy đủ thông tin địa chỉ.");
      return;
    }
    setSavingAddress(true);
    setAddressFormError(null);
    try {
      const created = await addressesApi.create({
        receiverName: form.receiverName.trim(),
        phoneNumber: form.phoneNumber.trim(),
        province: form.province.trim(),
        district: form.district.trim(),
        ward: form.ward.trim(),
        streetAddress: form.streetAddress.trim(),
        isDefault: addresses.length === 0,
      });
      setAddresses((prev) => [created, ...prev]);
      setSelectedAddressId(created.id);
      setAddressForm(EMPTY_ADDRESS_FORM);
      setShowAddressForm(false);
    } catch (err: unknown) {
      setAddressFormError(errMsg(err, "Không lưu được địa chỉ"));
    } finally {
      setSavingAddress(false);
    }
  };

  const onPay = async () => {
    if (payingRef.current) return;
    if (selectedAddressId == null) {
      setError("Vui lòng chọn địa chỉ nhận hàng trước khi thanh toán.");
      return;
    }
    payingRef.current = true;
    setError(null);
    setPaying(true);
    try {
      const res = await paymentsApi.createVnpay({ addressId: selectedAddressId });
      const paymentUrl = res?.paymentUrl;
      if (typeof paymentUrl !== "string" || paymentUrl === "") {
        throw new Error("Máy chủ không trả về đường dẫn thanh toán.");
      }
      let parsed: URL;
      try {
        parsed = new URL(paymentUrl);
      } catch {
        throw new Error("Đường dẫn thanh toán không hợp lệ.");
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("Đường dẫn thanh toán không hợp lệ.");
      }
      window.location.assign(parsed.toString());
    } catch (err: unknown) {
      setError(errMsg(err, "Không tạo được thanh toán VNPAY"));
      setPaying(false);
      payingRef.current = false;
    }
  };

  if (authLoading || loading) return <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6"><LoadingState label="Đang chuẩn bị thanh toán..." /></div>;
  if (user == null) return null;
  if (error != null && summary == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState message={error} onRetry={() => window.location.reload()} />
        <div className="mt-4 text-center">
          <Link href="/cart" className="text-sm text-zinc-500 underline hover:text-zinc-900">
            Quay lại giỏ hàng
          </Link>
        </div>
      </div>
    );
  }
  if (summary == null) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <ErrorState
          message={error ?? "Máy chủ trả về dữ liệu thanh toán không hợp lệ."}
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }
  if (summary.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <EmptyState
          title="Giỏ hàng trống"
          description="Thêm sản phẩm trước khi thanh toán."
          action={<Link href="/products" className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">Tiếp tục mua sắm</Link>}
        />
      </div>
    );
  }

  const sellerDiscount = summary.sellerDiscountAmount;
  const adminDiscount = summary.adminDiscountAmount;
  const shippingFee = summary.shippingFee;
  const shippingDiscount = summary.shippingDiscountAmount;
  const total = summary.customerPaidAmount ?? summary.total;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Thanh toán</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Nhấn nút thanh toán để chuyển sang VNPAY Sandbox.
      </p>

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Địa chỉ nhận hàng</h2>
            <p className="mt-1 text-xs text-zinc-500">Bắt buộc chọn một địa chỉ trước khi thanh toán.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setShowAddressForm((v) => !v)}>
            {showAddressForm ? "Đóng biểu mẫu" : "+ Thêm địa chỉ"}
          </Button>
        </div>

        {addressesLoading ? (
          <div className="mt-3"><LoadingState label="Đang tải địa chỉ..." /></div>
        ) : addressesError != null ? (
          <div className="mt-3"><Alert tone="error">{addressesError}</Alert></div>
        ) : addresses.length === 0 ? (
          <div className="mt-3"><Alert tone="warning">Bạn chưa có địa chỉ nhận hàng. Hãy tạo địa chỉ bên dưới.</Alert></div>
        ) : (
          <div className="mt-3 space-y-2">
            {addresses.map((address) => (
              <label
                key={address.id}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
                  selectedAddressId === address.id
                    ? "border-zinc-900 bg-zinc-50 dark:border-zinc-100 dark:bg-zinc-900"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <input
                  type="radio"
                  name="shippingAddress"
                  value={address.id}
                  checked={selectedAddressId === address.id}
                  onChange={() => setSelectedAddressId(address.id)}
                  className="mt-1"
                />
                <span className="min-w-0">
                  <span className="font-semibold">{address.receiverName}</span> · {address.phoneNumber}
                  {address.isDefault && (
                    <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-700">Mặc định</span>
                  )}
                  <span className="mt-1 block text-zinc-500">
                    {address.streetAddress}, {address.ward}, {address.district}, {address.province}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}

        {showAddressForm && (
          <form onSubmit={saveAddress} className="mt-4 grid gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-2 dark:border-zinc-800">
            <Input
              label="Người nhận"
              value={addressForm.receiverName}
              onChange={(e) => setAddressForm((f) => ({ ...f, receiverName: e.target.value }))}
              maxLength={100}
              required
            />
            <Input
              label="Số điện thoại"
              value={addressForm.phoneNumber}
              onChange={(e) => setAddressForm((f) => ({ ...f, phoneNumber: e.target.value }))}
              minLength={5}
              maxLength={20}
              required
            />
            <Input label="Tỉnh / Thành phố" value={addressForm.province} onChange={(e) => setAddressForm((f) => ({ ...f, province: e.target.value }))} required />
            <Input label="Quận / Huyện" value={addressForm.district} onChange={(e) => setAddressForm((f) => ({ ...f, district: e.target.value }))} required />
            <Input label="Phường / Xã" value={addressForm.ward} onChange={(e) => setAddressForm((f) => ({ ...f, ward: e.target.value }))} required />
            <Input label="Địa chỉ cụ thể" value={addressForm.streetAddress} onChange={(e) => setAddressForm((f) => ({ ...f, streetAddress: e.target.value }))} required />
            {addressFormError != null && <div className="sm:col-span-2"><Alert tone="error">{addressFormError}</Alert></div>}
            <div className="sm:col-span-2">
              <Button type="submit" loading={savingAddress}>Lưu và chọn địa chỉ</Button>
            </div>
          </form>
        )}

        {selectedAddress != null && (
          <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">
            Sẽ giao đến: {selectedAddress.receiverName} — {selectedAddress.streetAddress}, {selectedAddress.ward}, {selectedAddress.district}, {selectedAddress.province}
          </p>
        )}
      </Card>

      {summary.shops.map((shop) => {
        const shopItems = summary.items.filter((i) => i.shop.id === shop.shopId);
        return (
          <Card key={shop.shopId} className="mt-4 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{shop.shopName}</h2>
              <span className="text-xs text-zinc-500">{shopItems.length} sản phẩm</span>
            </div>
            <ul className="mt-3 space-y-2">
              {shopItems.map((item) => (
                <li key={item.cartItemId} className="flex gap-3 py-2">
                  {item.product.image != null ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.product.image} alt={item.product.name} className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-[10px] text-zinc-400 dark:bg-zinc-900">
                      Không ảnh
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{item.product.name}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">x{item.quantity} · {fmtPrice(item.unitPrice)}</p>
                  </div>
                  <span className="shrink-0 text-sm font-medium">{fmtPrice(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between border-t border-zinc-100 pt-3 text-sm dark:border-zinc-800">
              <span className="text-zinc-500">Tạm tính shop</span>
              <span className="font-semibold text-rose-600">{fmtPrice(shop.subtotal)}</span>
            </div>
            {shop.sellerDiscount != null && !isZero(shop.sellerDiscount) && (
              <div className="flex items-center justify-between text-xs text-emerald-600">
                <span>Giảm giá người bán</span>
                <span>−{fmtPrice(shop.sellerDiscount)}</span>
              </div>
            )}
            {shop.shippingFee != null && (
              <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Phí vận chuyển</span>
                <span>{isZero(shop.shippingFee) ? "Miễn phí" : fmtPrice(shop.shippingFee)}</span>
              </div>
            )}
          </Card>
        );
      })}

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-6">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tổng kết thanh toán</h2>
        <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-900">
          <MoneyRow label={`Tạm tính (${summary.itemCount} sản phẩm)`} value={fmtPrice(summary.subtotal ?? summary.productAmount ?? "0")} />
          {sellerDiscount != null && !isZero(sellerDiscount) && (
            <MoneyRow label="Giảm giá người bán" value={`−${fmtPrice(sellerDiscount)}`} tone="success" />
          )}
          {adminDiscount != null && !isZero(adminDiscount) && (
            <MoneyRow label="Giảm giá từ sàn" value={`−${fmtPrice(adminDiscount)}`} tone="success" />
          )}
          {shippingFee != null && (
            <MoneyRow
              label="Phí vận chuyển"
              value={isZero(shippingFee) ? "Miễn phí" : fmtPrice(shippingFee)}
              tone={isZero(shippingFee) ? "success" : "neutral"}
            />
          )}
          {shippingDiscount != null && !isZero(shippingDiscount) && (
            <MoneyRow label="Mã freeship đã áp dụng" value={`−${fmtPrice(shippingDiscount)}`} tone="success" />
          )}
          <div className="flex items-center justify-between py-3">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Tổng thanh toán</span>
            <span className="text-xl font-bold text-rose-600">{fmtPrice(total)}</span>
          </div>
        </div>

        <div className="mt-3 rounded-lg bg-zinc-50 px-3 py-2.5 text-sm dark:bg-zinc-900">
          Phương thức: <span className="font-semibold">VNPAY</span> (Sandbox)
        </div>

        <Alert tone="info">
          <p className="font-medium">Chỉ chấp nhận thanh toán online qua VNPAY ở giai đoạn này.</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Không áp dụng COD. Bạn sẽ được chuyển đến cổng VNPAY Sandbox.</p>
        </Alert>

        {error != null && (
          <div className="mt-3">
            <Alert tone="error">{error}</Alert>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2">
          <Button loading={paying} onClick={() => void onPay()} size="lg" className="w-full" disabled={selectedAddressId == null}>
            Thanh toán qua VNPAY
          </Button>
          {selectedAddressId == null && (
            <p className="text-center text-xs text-amber-600">Chọn địa chỉ nhận hàng (bắt buộc) để thanh toán.</p>
          )}
          <Link
            href="/cart"
            className="rounded-xl border border-zinc-300 px-4 py-2.5 text-center text-sm text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-900"
          >
            Quay lại giỏ hàng
          </Link>
        </div>
      </Card>
    </div>
  );
}
