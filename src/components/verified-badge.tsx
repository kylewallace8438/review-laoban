/** Pill shown next to a provider whose owner has been verified by an admin. */
export function VerifiedBadge({ size = "sm" }: { size?: "sm" | "md" }) {
  const md = size === "md";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-accent-ink/30 bg-accent/15 align-middle font-semibold whitespace-nowrap text-accent-ink ${
        md ? "px-2.5 py-0.5 text-sm" : "px-2 py-px text-xs"
      }`}
    >
      <svg
        viewBox="0 0 16 16"
        className={md ? "h-3.5 w-3.5" : "h-3 w-3"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 8.5 6.5 12 13 4.5" />
      </svg>
      Đã xác minh
    </span>
  );
}
