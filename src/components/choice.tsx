import type { ReactNode } from "react";

// Styled checkboxes and radios. Each keeps a real <input> (visually hidden, still focusable and
// submitted with the form); the label around it draws the state with `has-checked:` styles.

// Unselected: colored text on the page background. Selected: filled with the color, white text.
// The fills are deep enough for white text in both themes (good/bad text colors are lighter on dark).
const TONES = {
  neutral: "border-line text-foreground hover:border-accent-ink has-checked:border-accent has-checked:bg-accent has-checked:text-accent-fg",
  good: "border-good/50 text-good hover:border-good has-checked:border-good-solid has-checked:bg-good-solid has-checked:text-white",
  bad: "border-bad/50 text-bad hover:border-bad has-checked:border-bad-solid has-checked:bg-bad-solid has-checked:text-white",
};

const FOCUS = "has-focus-visible:ring-2 has-focus-visible:ring-accent-ink/50";

/** A pill that toggles a checkbox, with no visible tick box: selected pills fill with their tone. */
export function ToggleChip({
  name,
  value,
  defaultChecked,
  tone = "neutral",
  children,
}: {
  name: string;
  value: string | number;
  defaultChecked?: boolean;
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <label
      className={`inline-flex cursor-pointer items-center rounded-full border bg-background px-3 py-1 text-sm font-medium transition-colors select-none ${TONES[tone]} ${FOCUS}`}
    >
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="sr-only" />
      {children}
    </label>
  );
}

const SEGMENT_TONES = {
  neutral: "text-muted hover:text-foreground has-checked:bg-accent has-checked:text-accent-fg",
  good: "text-good has-checked:bg-good-solid has-checked:text-white",
  bad: "text-bad has-checked:bg-bad-solid has-checked:text-white",
};

/** A row of mutually exclusive options joined into one control (radio buttons). */
export function SegmentedChoice({
  name,
  options,
  defaultValue,
}: {
  name: string;
  options: { value: string; label: ReactNode; tone?: keyof typeof SEGMENT_TONES }[];
  defaultValue?: string;
}) {
  return (
    <div className="inline-flex gap-1 rounded-lg border border-line bg-background p-1">
      {options.map((o) => (
        <label
          key={o.value}
          className={`cursor-pointer rounded-md px-4 py-1.5 text-sm font-medium transition-colors select-none ${SEGMENT_TONES[o.tone ?? "neutral"]} ${FOCUS}`}
        >
          <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} className="sr-only" />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** A selectable card with a title and hint (radio button). */
export function ChoiceCard({
  name,
  value,
  defaultChecked,
  title,
  hint,
}: {
  name: string;
  value: string;
  defaultChecked?: boolean;
  title: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label
      className={`group flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 transition-colors hover:bg-card has-checked:border-accent-ink has-checked:bg-accent/10 ${FOCUS}`}
    >
      <input type="radio" name={name} value={value} defaultChecked={defaultChecked} className="sr-only" />
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-muted group-has-checked:border-accent-ink">
        <span className="hidden h-2 w-2 rounded-full bg-accent-ink group-has-checked:block" />
      </span>
      <span>
        <span className="block">{title}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}
