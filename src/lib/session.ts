import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

// Better Auth hands back bigint ids as strings ("42"); the app's tables use numbers.
function withNumericId<T extends { user: { id: string } }>(session: T) {
  return { ...session, user: { ...session.user, id: Number(session.user.id) } };
}

/** The signed-in session, looked up once per request however many components ask (header, chat, page). */
export const getSession = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? withNumericId(session) : null;
});

export async function requireUser(returnTo = "/") {
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(returnTo)}`);
  return session.user;
}

export async function requireStaff() {
  const session = await getSession();
  if (!session || (session.user.role !== "admin" && session.user.role !== "mod")) {
    redirect("/");
  }
  return session.user;
}
