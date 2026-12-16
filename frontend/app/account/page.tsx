"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth-context";
import { errMsg, fmtDateTime } from "../../lib/format";
import { authApi, type AuthUser } from "../../lib/api";
import { authStorage } from "../../lib/auth-storage";
import { Alert, Button, Card, Input, LinkButton, LoadingState, PageHeader } from "../../components/ui";

export default function AccountPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [me, setMe] = useState<AuthUser | null>(user ?? null);
  const [meLoading, setMeLoading] = useState(user == null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (user == null) {
      router.replace("/login");
      return;
    }
    setFullName(user.fullName ?? "");
    // Refresh from API (the real profile); falls back to context user.
    const token = authStorage.getAccessToken();
    if (token == null) return;
    setMeLoading(true);
    void authApi
      .me(token)
      .then((u) => {
        setMe(u as AuthUser);
        setFullName((u as AuthUser).fullName ?? "");
        setMeLoading(false);
      })
      .catch((err: unknown) => {
        setError(errMsg(err, "Không tải được thông tin tài khoản"));
        setMe(user);
        setMeLoading(false);
      });
  }, [loading, user, router]);

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = fullName.trim();
    if (name.length === 0) {
      setError("Vui lòng nhập họ và tên.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Backend may or may not support profile update; try PATCH /users/me or PUT /auth/me.
      // We attempt authApi.updateMe if available; otherwise show a message.
      // Fallback: call the generic authed request directly so the page never crashes.
      const token = authStorage.getAccessToken();
      if (token == null) throw new Error("Phiên đăng nhập hết hạn.");
      // Try to use a profile update endpoint if the backend exposes it.
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/users/me`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fullName: name }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const msg =
          (body != null && typeof body === "object" && "message" in body
            ? String((body as { message: unknown }).message)
            : null) ?? `HTTP ${res.status}`;
        throw new Error(msg);
      }
      const updated = (await res.json()) as AuthUser;
      setMe(updated);
      setError(null);
    } catch (err: unknown) {
      setError(errMsg(err, "Cập nhật thất bại. Tính năng có thể chưa được backend hỗ trợ."));
    } finally {
      setSaving(false);
    }
  };

  const onChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (currentPassword.length === 0) {
      setPasswordError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 100) {
      setPasswordError("Mật khẩu mới phải có từ 8 đến 100 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Xác nhận mật khẩu mới không khớp.");
      return;
    }

    setPasswordSaving(true);
    try {
      const result = await authApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(result.message);
    } catch (cause: unknown) {
      setPasswordError(errMsg(cause, "Đổi mật khẩu thất bại. Vui lòng thử lại."));
    } finally {
      setPasswordSaving(false);
    }
  };

  if (loading || meLoading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <LoadingState label="Đang tải tài khoản..." />
      </div>
    );
  }
  if (user == null || me == null) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <PageHeader title="Tài khoản" description="Thông tin hồ sơ của bạn trên NowMall." back={{ href: "/", label: "Trang chủ" }} />

      {error != null && <Alert tone="error">{error}</Alert>}

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-lg font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
            {(me.fullName || me.email).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">{me.fullName}</p>
            <p className="text-sm text-zinc-500">{me.email}</p>
            <p className="mt-0.5 text-xs text-zinc-400">
              Vai trò: {me.role} · Tạo lúc {fmtDateTime(me.createdAt)}
            </p>
          </div>
        </div>

        <form onSubmit={onSave} className="mt-6 space-y-3">
          <Input
            label="Họ và tên"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={100}
          />
          <Input label="Email" value={me.email} disabled hint="Email không thể thay đổi." />
          <div className="flex gap-2">
            <Button type="submit" loading={saving}>
              Lưu thay đổi
            </Button>
            <LinkButton
              href={me.role === "USER" ? "/orders" : me.role === "SELLER" ? "/seller/dashboard" : "/admin/dashboard"}
              variant="outline"
            >
              {me.role === "USER" ? "Đơn hàng của tôi" : me.role === "SELLER" ? "Khu vực bán hàng" : "Khu vực quản trị"}
            </LinkButton>
          </div>
        </form>

        <p className="mt-4 text-xs text-zinc-400">
          Nếu việc cập nhật tên chưa được backend hỗ trợ, hệ thống sẽ báo lỗi — thông tin hiển thị vẫn là dữ liệu thực từ API, không có dữ liệu giả.
        </p>
      </Card>

      <Card className="rounded-3xl border-zinc-200/70 bg-white/90 p-5 shadow-[0_18px_50px_-32px_rgba(15,23,42,0.28)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mb-4">
          <h2 className="font-semibold text-zinc-900 dark:text-zinc-100">Đổi mật khẩu</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Mật khẩu mới cần từ 8 đến 100 ký tự. Bạn vẫn giữ phiên đăng nhập hiện tại sau khi đổi.
          </p>
        </div>
        <form onSubmit={onChangePassword} className="space-y-3">
          <Input
            label="Mật khẩu hiện tại"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          <Input
            label="Mật khẩu mới"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            maxLength={100}
            required
          />
          <Input
            label="Xác nhận mật khẩu mới"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            maxLength={100}
            required
          />
          {passwordError != null && <Alert tone="error">{passwordError}</Alert>}
          {passwordSuccess != null && <Alert tone="success">{passwordSuccess}</Alert>}
          <Button type="submit" loading={passwordSaving}>
            Cập nhật mật khẩu
          </Button>
        </form>
      </Card>

      <Card className="flex flex-wrap gap-2 p-4">
        {me.role === "USER" ? (
          <>
            <LinkButton href="/returns/me" variant="ghost" size="sm">
              Trả hàng
            </LinkButton>
            <LinkButton href="/cart" variant="ghost" size="sm">
              Giỏ hàng
            </LinkButton>
            <LinkButton href="/orders" variant="ghost" size="sm">
              Đơn hàng
            </LinkButton>
            <LinkButton href="/livestreams" variant="ghost" size="sm">
              Livestream
            </LinkButton>
          </>
        ) : (
          <LinkButton
            href={me.role === "SELLER" ? "/seller/dashboard" : "/admin/dashboard"}
            variant="outline"
            size="sm"
          >
            {me.role === "SELLER" ? "Khu vực bán hàng" : "Khu vực quản trị"}
          </LinkButton>
        )}
      </Card>
    </div>
  );
}
