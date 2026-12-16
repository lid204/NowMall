"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "../../lib/auth-context";
import { errMsg } from "../../lib/format";
import { Alert, Button, Card, Input, PageHeader } from "../../components/ui";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      router.push("/");
    } catch (err: unknown) {
      setError(errMsg(err, "Đăng nhập thất bại"));
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-12 sm:px-6 lg:py-16">
      <div className="w-full">
        <PageHeader
          title="Đăng nhập NowMall"
          description="Đăng nhập để mua sắm, theo dõi đơn hàng và tham gia livestream."
        />
      </div>

      <Card className="mt-6 w-full rounded-3xl border-zinc-200/70 bg-white/90 p-6 shadow-[0_24px_70px_-38px_rgba(15,23,42,0.32)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 sm:p-8">
        <form onSubmit={onSubmit} className="space-y-4">
          <Input
            label="Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />

          <Input
            label="Mật khẩu"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            hint="Ít nhất 8 ký tự."
          />

          <div className="-mt-1 text-right">
            <Link
              href="/forgot-password"
              className="text-sm font-medium text-zinc-600 underline hover:text-rose-600 dark:text-zinc-400"
            >
              Quên mật khẩu?
            </Link>
          </div>

          {error != null && <Alert tone="error">{error}</Alert>}

          <Button type="submit" loading={loading} size="lg" className="w-full">
            Đăng nhập
          </Button>
        </form>

        <p className="mt-4 text-center text-sm text-zinc-500">
          Chưa có tài khoản?{" "}
          <Link href="/register" className="font-medium text-zinc-900 underline hover:text-rose-600 dark:text-zinc-100">
            Đăng ký
          </Link>
        </p>
      </Card>
    </div>
  );
}
