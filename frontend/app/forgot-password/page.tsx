"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Input, PageHeader } from "../../components/ui";
import { authApi } from "../../lib/api";
import { errMsg } from "../../lib/format";

type Step = "request" | "reset";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requestOtp = async (event: FormEvent) => {
    event.preventDefault();
    const normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail === "") {
      setError("Vui lòng nhập email.");
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);
    setDevOtp(null);
    try {
      const result = await authApi.forgotPassword({ email: normalizedEmail });
      setEmail(normalizedEmail);
      setMessage(result.message);
      setDevOtp(result.devOtp ?? null);
      setOtp(result.devOtp ?? "");
      setStep("reset");
    } catch (cause: unknown) {
      setError(errMsg(cause, "Không thể yêu cầu mã OTP. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setMessage(null);

    if (!/^\d{6}$/.test(otp)) {
      setError("Mã OTP phải gồm đúng 6 chữ số.");
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 100) {
      setError("Mật khẩu mới phải có từ 8 đến 100 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Xác nhận mật khẩu mới không khớp.");
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword({ email, otp, newPassword });
      router.replace("/login");
    } catch (cause: unknown) {
      setError(errMsg(cause, "Không thể đặt lại mật khẩu. Vui lòng thử lại."));
      setLoading(false);
    }
  };

  const backToRequest = () => {
    setStep("request");
    setOtp("");
    setNewPassword("");
    setConfirmPassword("");
    setMessage(null);
    setDevOtp(null);
    setError(null);
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-12 sm:px-6 lg:py-16">
      <div className="w-full">
        <PageHeader
          title="Quên mật khẩu"
          description={
            step === "request"
              ? "Nhập email tài khoản để nhận mã xác nhận."
              : "Nhập mã OTP và chọn mật khẩu mới cho tài khoản."
          }
          back={{ href: "/login", label: "Đăng nhập" }}
        />
      </div>

      <Card className="mt-6 w-full rounded-3xl border-zinc-200/70 bg-white/90 p-6 shadow-[0_24px_70px_-38px_rgba(15,23,42,0.32)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-8">
        {step === "request" ? (
          <form onSubmit={requestOtp} className="space-y-4">
            <Input
              label="Email"
              type="email"
              required
              maxLength={255}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
            />
            {error != null && <Alert tone="error">{error}</Alert>}
            <Button type="submit" loading={loading} size="lg" className="w-full">
              Nhận mã OTP
            </Button>
          </form>
        ) : (
          <form onSubmit={resetPassword} className="space-y-4">
            {message != null && <Alert tone="success">{message}</Alert>}
            {devOtp != null && (
              <Alert tone="warning">
                Mã OTP phát triển: <strong>{devOtp}</strong>. Mã này chỉ xuất hiện khi SMTP chưa được cấu hình.
              </Alert>
            )}
            <Input label="Email" type="email" value={email} disabled />
            <Input
              label="Mã OTP"
              value={otp}
              onChange={(event) =>
                setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={6}
              maxLength={6}
              required
              hint="Mã gồm 6 chữ số và có hiệu lực trong 10 phút."
            />
            <Input
              label="Mật khẩu mới"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={100}
              required
            />
            <Input
              label="Xác nhận mật khẩu mới"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={100}
              required
            />
            {error != null && <Alert tone="error">{error}</Alert>}
            <Button type="submit" loading={loading} size="lg" className="w-full">
              Đặt lại mật khẩu
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              className="w-full"
              onClick={backToRequest}
            >
              Yêu cầu mã mới
            </Button>
          </form>
        )}

        <p className="mt-4 text-center text-sm text-zinc-500">
          Đã nhớ mật khẩu?{" "}
          <Link href="/login" className="font-medium text-zinc-900 underline hover:text-rose-600 dark:text-zinc-100">
            Đăng nhập
          </Link>
        </p>
      </Card>
    </div>
  );
}
