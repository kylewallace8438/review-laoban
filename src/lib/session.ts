import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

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
