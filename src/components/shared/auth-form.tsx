"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, Input } from "@/components/ui/primitives";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register" ? { name, email, password } : { email, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as {
        ok: boolean;
        error?: { message: string };
      };

      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "خطا در ورود به حساب کاربری.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("خطا در برقراری ارتباط با سرور.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md p-6">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-xl font-bold text-white">
            ح
          </div>
          <h1 className="text-xl font-bold text-stone-900">
            {mode === "login" ? "ورود به حسابم" : "ساخت حساب کاربری"}
          </h1>
          <p className="mt-1 text-xs text-stone-500">
            دفتر مالی هوشمند با ثبت صوتی فارسی
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1.5 block text-xs font-medium text-stone-700"
              >
                نام و نام خانوادگی
              </label>
              <Input
                id="auth-name"
                type="text"
                required
                minLength={2}
                placeholder="مثال: علی محمدی"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-stone-700"
            >
              ایمیل
            </label>
            <Input
              id="auth-email"
              type="email"
              dir="ltr"
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-stone-700"
            >
              رمز عبور
            </label>
            <Input
              id="auth-password"
              type="password"
              dir="ltr"
              required
              minLength={8}
              placeholder="حداقل ۸ کاراکتر"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {error}
            </div>
          )}

          <Button type="submit" disabled={submitting} className="w-full" size="lg">
            {submitting
              ? "لطفاً صبر کنید..."
              : mode === "login"
                ? "ورود"
                : "ثبت‌نام و شروع"}
          </Button>
        </form>

        <div className="mt-5 border-t border-stone-100 pt-4 text-center text-xs text-stone-600">
          {mode === "login" ? (
            <>
              هنوز حساب ندارید؟{" "}
              <Link
                href="/register"
                className="font-semibold text-teal-700 hover:underline"
              >
                ثبت‌نام کنید
              </Link>
            </>
          ) : (
            <>
              قبلاً ثبت‌نام کرده‌اید؟{" "}
              <Link
                href="/login"
                className="font-semibold text-teal-700 hover:underline"
              >
                وارد شوید
              </Link>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
