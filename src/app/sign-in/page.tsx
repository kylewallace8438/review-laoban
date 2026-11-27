import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInButtons } from "@/components/provider-buttons";
import { enabledProviders } from "@/lib/auth";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Đăng nhập" };

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <div className="mx-auto max-w-sm space-y-4 py-8">
      <h1 className="text-2xl font-bold">Đăng nhập</h1>
      <p className="text-sm text-muted">
        Đăng nhập bằng tài khoản Google, Facebook hoặc Zalo. Chúng tôi không dùng mật khẩu hay SMS.
      </p>
      <Suspense>
        <Buttons {...props} />
      </Suspense>
    </div>
  );
}

async function Buttons({ searchParams }: PageProps<"/sign-in">) {
  const { next } = await searchParams;
  // Only allow same-site relative redirects.
  const target = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await getSession()) redirect(target);
  return <SignInButtons providers={enabledProviders} next={target} />;
}
