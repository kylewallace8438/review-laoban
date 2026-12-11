import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EmailSignInForm } from "@/components/email-auth";
import { SignInButtons } from "@/components/provider-buttons";
import { enabledProviders } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { getSession } from "@/lib/session";
import { Notice } from "@/components/notice";

export const metadata: Metadata = { title: "Đăng nhập" };

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <div className="mx-auto max-w-sm space-y-4 py-8">
      <h1 className="text-2xl font-bold">Đăng nhập</h1>
      <Suspense>
        <SignIn {...props} />
      </Suspense>
    </div>
  );
}

async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const { next, error } = await searchParams;
  const target = safeNext(next);
  if (await getSession()) redirect(target);
  return (
    <div className="space-y-4">
      {error && (
        <Notice tone="error" title="Liên kết xác nhận đã hết hạn hoặc không hợp lệ">
          Hãy đăng nhập để nhận liên kết mới.
        </Notice>
      )}
      <EmailSignInForm next={target} />
      {enabledProviders.length > 0 && (
        <>
          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" /> hoặc <span className="h-px flex-1 bg-line" />
          </div>
          <SignInButtons providers={enabledProviders} next={target} />
        </>
      )}
    </div>
  );
}
