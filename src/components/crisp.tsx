import { getSession } from "@/lib/session";
import { CrispChat } from "./crisp-chat";

/** Crisp chat widget, on when CRISP_WEBSITE_ID is set (read at runtime, no rebuild needed). */
export async function Crisp() {
  // The session read makes this render per request, so the env value is read at runtime too.
  const session = await getSession();
  const websiteId = process.env.CRISP_WEBSITE_ID;
  if (!websiteId) return null;
  const user = session?.user;
  return (
    <CrispChat
      websiteId={websiteId}
      user={
        user
          ? {
              name: user.name,
              // Zalo sign-ins have a placeholder address, not a real email.
              email: user.email.endsWith("@zalo.invalid") ? null : user.email,
            }
          : null
      }
    />
  );
}
