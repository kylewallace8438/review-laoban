import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EmailSignUpForm } from "@/components/email-auth";
import { SignInButtons } from "@/components/provider-buttons";
import { enabledProviders } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Tạo tài khoản" };

export default function SignUpPage(props: PageProps<"/sign-up">) {
  return (
    <div className="mx-auto max-w-sm space-y-4 py-8">
      <h1 className="text-2xl font-bold">Tạo tài khoản</h1>
      <Suspense>
        <SignUp {...props} />
      </Suspense>
    </div>
  );
}

async function SignUp({ searchParams }: PageProps<"/sign-up">) {
  const target = safeNext((await searchParams).next);
  if (await getSession()) redirect(target);
  return (
    <div className="space-y-4">
      <EmailSignUpForm next={target} />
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
