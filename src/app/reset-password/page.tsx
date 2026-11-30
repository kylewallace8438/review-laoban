import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/email-auth";

export const metadata: Metadata = { title: "Đặt mật khẩu mới", robots: { index: false } };

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <div className="mx-auto max-w-sm space-y-4 py-8">
      <h1 className="text-2xl font-bold">Đặt mật khẩu mới</h1>
      <Suspense>
        <Reset {...props} />
      </Suspense>
    </div>
  );
}

async function Reset({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  if (error || typeof token !== "string") {
    return (
      <p className="text-sm">
        Liên kết đã hết hạn hoặc không hợp lệ.{" "}
        <Link href="/forgot-password" className="underline">
          Yêu cầu liên kết mới
        </Link>
      </p>
    );
  }
  return <ResetPasswordForm token={token} />;
}
