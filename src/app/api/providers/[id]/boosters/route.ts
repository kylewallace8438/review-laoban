import type { NextRequest } from "next/server";
import { listBoosters } from "@/lib/providers";

// Active boosters of a provider, for the booster picker on the review form.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/providers/[id]/boosters">) {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json([]);
  const boosters = await listBoosters(id);
  return Response.json(boosters.map((b) => ({ id: b.id, name: b.name, pricePerHour: b.pricePerHour })));
}
