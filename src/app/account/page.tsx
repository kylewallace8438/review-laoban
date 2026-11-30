import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { providerPath } from "@/lib/paths";
import { Suspense } from "react";
import { CreatePasswordButton } from "@/components/email-auth";
import { LinkAccountButton, PROVIDER_LABELS, SignOutButton } from "@/components/provider-buttons";
import { db, schema } from "@/db";
import { enabledProviders } from "@/lib/auth";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Tài khoản" };

export default function AccountPage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const user = await requireUser("/account");
  const [linked, managed] = await Promise.all([
    db.select({ providerId: schema.account.providerId }).from(schema.account).where(eq(schema.account.userId, user.id)),
    db
      .select({ name: schema.providers.name, slug: schema.providers.slug })
      .from(schema.providerMembers)
      .innerJoin(schema.providers, eq(schema.providers.id, schema.providerMembers.providerId))
      .where(eq(schema.providerMembers.userId, user.id)),
  ]);
  const linkedIds = new Set(linked.map((l) => l.providerId));
  const hasRealEmail = !user.email.endsWith("@zalo.invalid");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{user.name}</h1>
        <SignOutButton />
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Tài khoản liên kết</h2>
        <p className="text-sm text-muted">
          Thêm cách đăng nhập để dùng cách nào cũng được. Mỗi tài khoản liên kết giúp xác nhận bạn là người thật.
        </p>
        <ul className="divide-y divide-line rounded-xl border border-line">
          <li className="flex items-center justify-between gap-2 p-3">
            <span>
              Email & mật khẩu
              {hasRealEmail && <span className="block text-xs text-muted">{user.email}</span>}
            </span>
            {linkedIds.has("credential") ? (
              <span className="text-sm text-good">✓ Đã có mật khẩu</span>
            ) : hasRealEmail ? (
              <CreatePasswordButton email={user.email} />
            ) : (
              <span className="text-xs text-muted">Tài khoản Zalo không có email</span>
            )}
          </li>
          {enabledProviders.map((p) => (
            <li key={p} className="flex items-center justify-between p-3">
              <span>{PROVIDER_LABELS[p]}</span>
              {linkedIds.has(p) ? <span className="text-sm text-good">✓ Đã liên kết</span> : <LinkAccountButton provider={p} />}
            </li>
          ))}
        </ul>
      </section>

      {managed.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Trang doanh nghiệp bạn quản lý</h2>
          <ul className="list-disc pl-5">
            {managed.map((m) => (
              <li key={m.slug}>
                <Link href={providerPath(m.slug)} className="underline">
                  {m.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(user.role === "admin" || user.role === "mod") && (
        <Link href="/admin" className="btn-ghost">
          Trang quản trị
        </Link>
      )}
    </div>
  );
}
