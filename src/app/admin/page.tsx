import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { mergeProviders, resolveReport, reviewClaim } from "@/app/actions";
import { db, schema } from "@/db";
import { formatDate } from "@/lib/format";
import { providerPath, reviewPath } from "@/lib/paths";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Quản trị", robots: { index: false } };

const { claimRequests, providers, user, reports, posts, comments } = schema;

// A report points at a post or comment by id; join through to the review it
// belongs to so the moderator gets a link (/p/<provider>/<review>).
const reportedComment = alias(comments, "reported_comment");
const reportedPost = alias(posts, "reported_post");
const reportedProvider = alias(providers, "reported_provider");

export default function AdminPage(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <Admin {...props} />
    </Suspense>
  );
}

const MERGE_MESSAGES: Record<string, string> = {
  ok: "Đã gộp trang.",
  invalid: "Hãy nhập hai slug khác nhau.",
  notfound: "Không tìm thấy một trong hai trang.",
};

async function Admin({ searchParams }: PageProps<"/admin">) {
  await requireStaff();
  const { merge } = await searchParams;

  const [claims, openReports] = await Promise.all([
    db
      .select({
        claim: claimRequests,
        providerName: providers.name,
        providerSlug: providers.slug,
        providerCreatedBy: providers.createdBy,
        userName: user.name,
        userEmail: user.email,
      })
      .from(claimRequests)
      .innerJoin(providers, eq(providers.id, claimRequests.providerId))
      .innerJoin(user, eq(user.id, claimRequests.userId))
      .where(eq(claimRequests.status, "pending"))
      .orderBy(desc(claimRequests.createdAt)),
    db
      .select({
        report: reports,
        reporterName: user.name,
        reviewSlug: reportedPost.slug,
        providerSlug: reportedProvider.slug,
      })
      .from(reports)
      .innerJoin(user, eq(user.id, reports.reporterId))
      .leftJoin(reportedComment, and(eq(reports.targetType, "comment"), eq(reportedComment.id, reports.targetId)))
      .leftJoin(
        reportedPost,
        sql`(${reports.targetType} = 'post' AND ${reportedPost.id} = ${reports.targetId}) OR ${reportedPost.id} = ${reportedComment.postId}`,
      )
      .leftJoin(
        reportedProvider,
        sql`${reportedProvider.id} = ${reportedPost.providerId} OR (${reports.targetType} = 'provider' AND ${reportedProvider.id} = ${reports.targetId})`,
      )
      .where(eq(reports.status, "open"))
      .orderBy(desc(reports.createdAt))
      .limit(50),
  ]);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Quản trị</h1>

      <section className="space-y-3">
        <h2 className="font-semibold">Yêu cầu xác minh ({claims.length})</h2>
        {claims.length === 0 && <p className="text-sm text-muted">Không có yêu cầu nào.</p>}
        {claims.map(({ claim, providerName, providerSlug, providerCreatedBy, userName, userEmail }) => (
          <div key={claim.id} className="space-y-2 rounded-xl border border-line p-4 text-sm">
            <div>
              <Link href={providerPath(providerSlug)} className="font-semibold underline">
                {providerName}
              </Link>{" "}
              · bởi {userName} ({userEmail}) · {formatDate(claim.createdAt)}
              {providerCreatedBy === claim.userId && " · trang do người này tạo"}
            </div>
            <div>
              <span className="font-medium">Cách:</span> {claim.method} · <span className="font-medium">Bằng chứng:</span>{" "}
              <span className="whitespace-pre-line">{claim.evidence}</span>
            </div>
            <form action={reviewClaim} className="flex flex-wrap gap-2">
              <input type="hidden" name="claimId" value={claim.id} />
              <input name="note" placeholder="Ghi chú (tùy chọn)" className="input max-w-xs" />
              <button name="decision" value="approve" className="btn">
                Duyệt
              </button>
              <button name="decision" value="reject" className="btn-ghost">
                Từ chối
              </button>
            </form>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Báo cáo ({openReports.length})</h2>
        {openReports.length === 0 && <p className="text-sm text-muted">Không có báo cáo nào.</p>}
        {openReports.map(({ report, reporterName, reviewSlug, providerSlug }) => (
          <div key={report.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-sm">
            <div>
              {providerSlug ? (
                <Link
                  href={reviewSlug ? reviewPath(providerSlug, reviewSlug) : providerPath(providerSlug)}
                  className="underline"
                >
                  {{ post: "Review", comment: "Bình luận", provider: "Trang nhà cung cấp" }[report.targetType]}
                </Link>
              ) : (
                "Nội dung đã xóa"
              )}{" "}
              · “{report.reason}” · bởi {reporterName}
            </div>
            <form action={resolveReport} className="flex gap-2">
              <input type="hidden" name="reportId" value={report.id} />
              <button name="decision" value="hide" className="btn">
                Ẩn nội dung
              </button>
              <button name="decision" value="dismiss" className="btn-ghost">
                Bỏ qua
              </button>
            </form>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Gộp trang trùng lặp</h2>
        {typeof merge === "string" && MERGE_MESSAGES[merge] && <p className="text-sm">{MERGE_MESSAGES[merge]}</p>}
        <form action={mergeProviders} className="flex flex-wrap gap-2">
          <input name="fromSlug" required placeholder="Slug trang trùng (sẽ bị gộp)" className="input max-w-xs" />
          <input name="intoSlug" required placeholder="Slug trang chính" className="input max-w-xs" />
          <button className="btn">Gộp</button>
        </form>
      </section>
    </div>
  );
}
