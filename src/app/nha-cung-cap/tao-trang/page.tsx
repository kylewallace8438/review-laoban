import type { Metadata } from "next";
import { Suspense } from "react";
import { OnePageNotice } from "@/components/one-page-notice";
import { otherManagedProvider } from "@/lib/providers";
import { requireUser } from "@/lib/session";
import { CreateProviderForm } from "./create-provider-form";

export const metadata: Metadata = { title: "Tạo trang dịch vụ" };

export default function CreateProviderPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Tạo trang dịch vụ kéo</h1>
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
        <SignedInForm />
      </Suspense>
    </div>
  );
}

async function SignedInForm() {
  const user = await requireUser("/nha-cung-cap/tao-trang");
  const own = await otherManagedProvider(user.id);
  if (own) return <OnePageNotice page={own} />;
  return <CreateProviderForm />;
}
