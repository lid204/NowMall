"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "../../lib/auth-context";
import { errMsg } from "../../lib/format";
import { Alert, Button, Card, Input, PageHeader } from "../../components/ui";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register(email, password, fullName);
      router.push("/login");
    } catch (err: unknown) {
      setError(errMsg(err, "Đăng ký thất bại"));
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-12 sm:px-6 lg:py-16">
      <div className="w-full">
        <PageHeader
          title="Tạo tài khoản NowMall"
          description="Mua sắm từ nhiều shop, thanh toán VNPAY an toàn và theo dõi đơn hàng minh bạch."
        />
      </div>

      <Card className="mt-6 w-full rounded-3xl border-zinc-200/70 bg-white/90 p-6 shadow-[0_24px_70px_-38px_rgba(15,23,42,0.32)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-8">
        <form onSubmit={onSubmit} className="space-y-4">
          <Input
            label="Họ và tên"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="name"
          />

          <Input
            label="Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />

          <Input
            label="Mật khẩu (tối thiểu 8 ký tự)"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />

          {error != null && <Alert tone="error">{error}</Alert>}

          <Button type="submit" loading={loading} size="lg" className="w-full">
            Đăng ký
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-zinc-500">
          Đã có tài khoản?{" "}
          <Link href="/login" className="font-medium text-zinc-900 underline hover:text-rose-600 dark:text-zinc-100">
            Đăng nhập
          </Link>
        </p>
      </Card>
    </div>
  );
}
