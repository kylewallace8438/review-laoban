import { connection } from "next/server";
import { Suspense } from "react";
import { ReviewCard } from "@/components/review-card";
import { latestReviews } from "@/lib/queries";

export default function HomePage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Review mới nhất</h1>
      <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
        <Feed />
      </Suspense>
    </div>
  );
}

async function Feed() {
  await connection();
  const reviews = await latestReviews();
  if (reviews.length === 0) {
    return <p className="text-muted">Chưa có review nào. Hãy là người đầu tiên!</p>;
  }
  return (
    <div className="space-y-3">
      {reviews.map((r) => (
        <ReviewCard key={r.id} review={r} />
      ))}
    </div>
  );
}
