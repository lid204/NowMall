"use client";

import { useEffect, useState } from "react";
import { sellerApi, type Shop } from "../../../lib/api";
import { errMsg, fmtDateTime, SHOP_STATUS_LABELS, statusLabel } from "../../../lib/format";
import {
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  LinkButton,
  LoadingState,
  PageHeader,
  Textarea,
  useToast,
} from "../../../components/ui";

const SHOP_TONE: Record<string, "warning" | "success" | "error"> = {
  PENDING: "warning",
  ACTIVE: "success",
  SUSPENDED: "error",
};

type FormState = { name: string; description: string; logo: string; returnAddress: string; returnPhone: string };

export default function SellerShopPage() {
  const { push } = useToast();
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [noShop, setNoShop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>({ name: "", description: "", logo: "", returnAddress: "", returnPhone: "" });

  useEffect(() => {
    let cancelled = false;
    void sellerApi
      .getMyShop()
      .then((s) => {
        if (cancelled) return;
        setShop(s);
        setForm({
          name: s.name,
          description: s.description ?? "",
          logo: s.logo ?? "",
          returnAddress: s.returnAddress ?? "",
          returnPhone: s.returnPhone ?? "",
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const e = err as { statusCode?: number };
        if (e?.statusCode === 404) {
          setNoShop(true);
          setLoading(false);
        } else {
          setError(errMsg(err, "Không tải được thông tin shop."));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSubmit = async (create: boolean) => {
    if (!form.name.trim()) {
      push("error", "Vui lòng nhập tên shop.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        logo: form.logo.trim() || undefined,
        returnAddress: form.returnAddress.trim() || undefined,
        returnPhone: form.returnPhone.trim() || undefined,
      };
      if (create) {
        await sellerApi.createShop(payload);
        push("success", "Đã tạo shop.");
      } else {
        await sellerApi.updateShop(payload);
        push("success", "Đã cập nhật shop.");
      }
      const s = await sellerApi.getMyShop();
      setShop(s);
      setForm({
        name: s.name,
        description: s.description ?? "",
        logo: s.logo ?? "",
        returnAddress: s.returnAddress ?? "",
        returnPhone: s.returnPhone ?? "",
      });
      setNoShop(false);
    } catch (err: unknown) {
      const msg = errMsg(err, create ? "Tạo shop thất bại." : "Cập nhật shop thất bại.");
      setError(msg);
      push("error", msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Thông tin shop" description="Cài đặt hồ sơ shop — tên, mô tả và logo." />
        <LoadingState label="Đang tải thông tin shop..." />
      </div>
    );
  }

  if (noShop) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <PageHeader title="Tạo Shop" description="Bạn chưa có shop. Mỗi SELLER chỉ sở hữu tối đa 1 shop." />
        {error != null && <ErrorState message={error} onRetry={() => window.location.reload()} />}
        <Card className="p-5 sm:p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onSubmit(true);
            }}
            className="space-y-4"
          >
            <Input label="Tên Shop *" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Ví dụ: Thời Trang Now" required />
            <Textarea label="Mô tả" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={3} placeholder="Mô tả ngắn về shop..." />
            <Input label="Logo URL" value={form.logo} onChange={(e) => setForm((f) => ({ ...f, logo: e.target.value }))} placeholder="https://..." />
            <Button type="submit" loading={saving}>
              Tạo Shop
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader
        title="Thông tin shop"
        description="Cập nhật hồ sơ shop — thay đổi sẽ hiển thị ở trang công khai của shop."
        actions={
          shop != null && (
            <>
              <LinkButton href={`/shops/${shop.id}`} variant="outline" size="sm">
                Xem trang public
              </LinkButton>
            </>
          )
        }
      />

      {shop != null && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            {shop.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shop.logo} alt={shop.name} className="h-12 w-12 rounded-xl border border-zinc-200 object-cover dark:border-zinc-800" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 text-sm text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900">
                LOGO
              </div>
            )}
            <div className="min-w-0">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">{shop.name}</p>
              <p className="text-xs text-zinc-500">slug: {shop.slug}</p>
            </div>
            <Badge tone={SHOP_TONE[shop.status] ?? "neutral"} className="ml-auto">
              {statusLabel(SHOP_STATUS_LABELS, shop.status)}
            </Badge>
          </div>
          <p className="mt-2 text-xs text-zinc-400">Tạo {fmtDateTime(shop.createdAt)} · Cập nhật {fmtDateTime(shop.updatedAt)}</p>
          {shop.status === "PENDING" && (
            <Alert tone="warning">
              Shop đang chờ duyệt. Bạn vẫn có thể chỉnh sửa thông tin trước khi được kích hoạt.
            </Alert>
          )}
          {shop.status === "SUSPENDED" && (
            <Alert tone="error">Shop đang bị tạm khóa. Liên hệ quản trị để được hỗ trợ.</Alert>
          )}
        </Card>
      )}

      {error != null && <ErrorState message={error} onRetry={() => window.location.reload()} />}

      <Card className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Chỉnh sửa thông tin</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSubmit(false);
          }}
          className="mt-4 space-y-4"
        >
          <Input label="Tên Shop *" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
          <Textarea label="Mô tả" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={3} placeholder="Mô tả ngắn về shop..." />
          <Input label="Logo URL" value={form.logo} onChange={(e) => setForm((f) => ({ ...f, logo: e.target.value }))} placeholder="https://..." />
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Địa chỉ nhận hàng trả</p>
            <p className="mt-0.5 text-xs text-zinc-500">
              Hiển thị cho khách khi shop duyệt yêu cầu trả hàng. Để trống nếu không nhận hàng trả tại địa chỉ cố định.
            </p>
            <div className="mt-3 space-y-3">
              <Input
                label="Địa chỉ trả hàng"
                value={form.returnAddress}
                maxLength={500}
                onChange={(e) => setForm((f) => ({ ...f, returnAddress: e.target.value }))}
                placeholder="Số nhà, đường, phường/xã, tỉnh/thành..."
              />
              <Input
                label="Số điện thoại nhận hàng trả"
                value={form.returnPhone}
                maxLength={50}
                onChange={(e) => setForm((f) => ({ ...f, returnPhone: e.target.value }))}
                placeholder="Ví dụ: 09xx xxx xxx"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              Cập nhật
            </Button>
            <LinkButton href="/seller/products" variant="outline" size="sm">
              Quản lý sản phẩm
            </LinkButton>
          </div>
        </form>
      </Card>
    </div>
  );
}
