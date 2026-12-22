import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { VerifiedBadge } from "@/components/verified-badge";
import { providerPath } from "@/lib/paths";
import { listManagedProviders } from "@/lib/providers";
import { getSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Dành cho nhà cung cấp",
  description: "Tạo trang cho dịch vụ kéo phó bản Delta Force của bạn: giới thiệu dịch vụ, người kéo và giá theo giờ.",
};

const CREATE = "/nha-cung-cap/tao-trang";

export default function ProviderHubPage() {
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold">Dành cho nhà cung cấp dịch vụ kéo</h1>
        <p className="text-muted">
          Tạo trang cho dịch vụ của bạn để người chơi tìm thấy, xem người kéo và giá theo giờ, đọc review thật.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Tự giới thiệu dịch vụ, khu vực và cách liên hệ.</li>
          <li>Quản lý danh sách người kéo và giá mỗi giờ của từng người.</li>
          <li>Sau khi được xác minh: huy hiệu “Đã xác minh” và trả lời review với nhãn “Phản hồi chính thức”.</li>
          <li>Mỗi tài khoản chỉ có 1 trang dịch vụ.</li>
          <li>Bạn không thể sửa hay xóa review của người chơi.</li>
        </ul>
      </section>
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
        <MyPages />
      </Suspense>
    </div>
  );
}

async function MyPages() {
  const session = await getSession();
  if (!session) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/sign-up?next=${encodeURIComponent(CREATE)}`} className="btn">
          Đăng ký để tạo trang
        </Link>
        <Link href={`/sign-in?next=${encodeURIComponent(CREATE)}`} className="text-sm underline">
          Đã có tài khoản? Đăng nhập
        </Link>
      </div>
    );
  }

  const pages = await listManagedProviders(session.user.id);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Trang dịch vụ của bạn</h2>
        {/* One page per account (createProviderPage). */}
        {pages.length === 0 && (
          <Link href={CREATE} className="btn">
            Tạo trang dịch vụ
          </Link>
        )}
      </div>
      {pages.length === 0 ? (
        <p className="text-sm text-muted">Bạn chưa có trang dịch vụ nào.</p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {pages.map((p) => (
            <li key={p.slug} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span className="flex flex-wrap items-center gap-2">
                <Link href={providerPath(p.slug)} className="font-semibold hover:underline">
                  {p.name}
                </Link>
                {p.status === "verified" ? (
                  <VerifiedBadge />
                ) : (
                  <span className="text-xs text-muted">{p.status === "pending" ? "Chờ xác minh" : "Chưa xác minh"}</span>
                )}
              </span>
              <span className="flex items-center gap-3 text-sm">
                <span className="text-muted">{p.reviewCount} review</span>
                {p.status === "unclaimed" && (
                  <Link href={`/claim/${p.slug}`} className="underline">
                    Gửi lại yêu cầu xác minh
                  </Link>
                )}
                <Link href={`${providerPath(p.slug)}/edit`} className="btn-ghost">
                  Quản lý
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
