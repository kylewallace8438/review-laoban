import type { ReactNode } from "react";

const TONES = {
  success: { box: "border-good/40 border-l-good bg-good/10", icon: "bg-good-solid", role: "status" },
  info: { box: "border-accent-ink/40 border-l-accent-ink bg-accent/10", icon: "bg-accent-ink", role: "status" },
  error: { box: "border-bad/40 border-l-bad bg-bad/10", icon: "bg-bad-solid", role: "alert" },
} as const;

const ICONS = {
  // Tick, "i", and "!" drawn on a filled circle.
  success: <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />,
  info: <path d="M8 7v5M8 4.25v.01" />,
  error: <path d="M8 3.5v5.5M8 12v.01" />,
};

/**
 * Feedback after an action: what happened, with an icon and a short entrance animation
 * (slide + fade, icon pop) so it's noticed. Errors are announced right away (role="alert").
 */
export function Notice({
  tone = "success",
  title,
  children,
  className = "",
}: {
  tone?: keyof typeof TONES;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <div role={t.role} className={`flex animate-notice-in gap-3 rounded-lg border border-l-4 p-3 text-sm ${t.box} ${className}`}>
      <span
        className={`flex h-6 w-6 shrink-0 animate-notice-icon items-center justify-center rounded-full text-white ${t.icon}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          {ICONS[tone]}
        </svg>
      </span>
      <div className="min-w-0 flex-1 space-y-0.5 self-center">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "text-muted" : undefined}>{children}</div>}
      </div>
    </div>
  );
}
