"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { sellerApi, type Shop } from "../../../lib/api";
import { useAuth } from "../../../lib/auth-context";

type FormState = { name: string; description: string; logo: string };

function TextInput(
  props: { label: string; value: string; onChange: (v: string) => void; required?: boolean },
) {
  return (
    <label className="block">
      <span className="text-sm text-zinc-600 dark:text-zinc-400">{props.label}</span>
      <input
        value={props.value}
        required={props.required}
        onChange={(e) => props.onChange(e.target.value)}
        className="mt-1 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
      />
    </label>
  );
}

export default function SellerShopPage() {
  const { user, loading } = useAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "no-shop" | "blocked">("loading");
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({ name: "", description: "", logo: "" });

  useEffect(() => {
    if (loading) return;
    if (user == null || user.role !== "SELLER") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState("blocked");
      return;
    }
    sellerApi
      .getMyShop()
      .then((s) => {
        setShop(s);
        setForm({ name: s.name, description: s.description ?? "", logo: s.logo ?? "" });
        setState("ready");
      })
      .catch((err: { statusCode?: number; message?: string }) => {
        if (err?.statusCode === 404) {
          setState("no-shop");
        } else {
          setError(err?.message ?? "Lỗi tải shop");
          setState("ready");
        }
      });
  }, [loading, user]);

  if (loading || state === "loading") {
    return <div className="p-8 text-center text-sm text-zinc-500">Đang tải...</div>;
  }
  if (state === "blocked") {
    return (
      <div className="p-8 text-center text-sm">
        Chỉ <span className="font-medium">SELLER</span> mới xem trang này.{" "}
        <Link href="/login" className="underline">
          Đăng nhập
        </Link>{" "}
        hoặc đăng ký seller (Admin cấp role SELLER).
      </div>
    );
  }

  const onSubmit = async (create: boolean) => {
    setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        logo: form.logo.trim() || undefined,
      };
      if (create) await sellerApi.createShop(payload);
      else await sellerApi.updateShop(payload);
      const s = await sellerApi.getMyShop();
      setShop(s);
      setForm({ name: s.name, description: s.description ?? "", logo: s.logo ?? "" });
      setState("ready");
    } catch (err) {
      const message =
        err != null && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Thao tác thất bại";
      setError(message);
    }
  };

  if (state === "no-shop") {
    return (
      <div className="mx-auto max-w-lg p-6">
        <h1 className="text-xl font-semibold">Tạo Shop — Seller</h1>
        <p className="mt-2 text-sm text-zinc-500">
          Bạn chưa có Shop. Mỗi SELLER chỉ sở hữu tối đa 1 Shop.
        </p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onSubmit(true);
          }}
        >
          <TextInput label="Tên Shop" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} required />
          <label className="block">
            <span className="text-sm text-zinc-600 dark:text-zinc-400">Mô tả</span>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
            />
          </label>
          <TextInput label="Logo URL" value={form.logo} onChange={(v) => setForm((f) => ({ ...f, logo: v }))} />
          {error != null && <p className="text-sm text-rose-600">{error}</p>}
          <button type="submit" className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Tạo Shop
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg p-6">
      <h1 className="text-xl font-semibold">Shop của tôi</h1>
      {shop != null && (
        <p className="mt-2 text-sm text-zinc-500">
          Trạng thái: <span className="font-medium text-zinc-900 dark:text-zinc-100">{shop.status}</span> · slug {shop.slug}
        </p>
      )}
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void onSubmit(false);
        }}
      >
        <TextInput label="Tên Shop" value={form.name} onChange={(v) => setForm((f) => ({ ...f, name: v }))} required />
        <label className="block">
          <span className="text-sm text-zinc-600 dark:text-zinc-400">Mô tả</span>
          <textarea
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            rows={3}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
          />
        </label>
        <TextInput label="Logo URL" value={form.logo} onChange={(v) => setForm((f) => ({ ...f, logo: v }))} />
        {error != null && <p className="text-sm text-rose-600">{error}</p>}
        <button type="submit" className="rounded-full bg-zinc-900 px-5 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
          Cập nhật
        </button>
      </form>
      {shop != null && (
        <div className="mt-4 flex gap-3">
          <Link href={`/shops/${shop.id}`} className="text-sm underline">
            Xem trang public
          </Link>
          <Link href="/seller/products" className="text-sm underline">
            Quản lý sản phẩm
          </Link>
        </div>
      )}
    </div>
  );
}
