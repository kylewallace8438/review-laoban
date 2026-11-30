/** Only allow same-site relative redirect targets like "/write". */
export function safeNext(next: string | string[] | undefined) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
