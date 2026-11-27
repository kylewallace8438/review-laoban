import Link from "next/link";
import { formatDate, stars } from "@/lib/format";

export type ReviewCardData = {
  id: string;
  title: string;
  rating: number;
  recommend: boolean;
  pros: string[];
  cons: string[];
  helpfulCount: number;
  commentCount: number;
  createdAt: Date;
  authorName: string;
  provider?: { name: string; slug: string; status: string };
};

export function ReviewCard({ review }: { review: ReviewCardData }) {
  return (
    <article className="rounded-xl border border-line bg-card p-4">
      {review.provider && (
        <Link href={`/p/${review.provider.slug}`} className="text-sm font-semibold text-accent">
          {review.provider.name}
          {review.provider.status === "verified" && " ✓"}
        </Link>
      )}
      <Link href={`/reviews/${review.id}`} className="mt-1 block text-lg font-semibold hover:underline">
        {review.title}
      </Link>
      <div className="mt-1 text-sm text-muted">
        <span className="text-amber-500">{stars(review.rating)}</span> ·{" "}
        {review.recommend ? "Nên dùng" : "Không nên dùng"} · {review.authorName} · {formatDate(review.createdAt)}
      </div>
      {(review.pros.length > 0 || review.cons.length > 0) && (
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <ul>
            {review.pros.slice(0, 3).map((p, i) => (
              <li key={i} className="text-good">
                + {p}
              </li>
            ))}
          </ul>
          <ul>
            {review.cons.slice(0, 3).map((c, i) => (
              <li key={i} className="text-bad">
                − {c}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 text-xs text-muted">
        👍 {review.helpfulCount} hữu ích · 💬 {review.commentCount} bình luận
      </div>
    </article>
  );
}
