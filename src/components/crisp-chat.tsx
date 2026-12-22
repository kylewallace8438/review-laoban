"use client";

import { useEffect, useRef } from "react";
import { currentTheme } from "./theme-toggle";

type CrispCommand = [string, string, unknown[]?];

declare global {
  interface Window {
    $crisp?: CrispCommand[] | { push: (command: CrispCommand) => void };
    CRISP_WEBSITE_ID?: string;
  }
}

function crisp(...command: CrispCommand) {
  window.$crisp ??= [];
  window.$crisp.push(command);
}

export const BUG_REPORT_MESSAGE = "Báo cáo lỗi Review Lão Bản";

/** The opener goes out at most once per this long; clicks in between only open the chat. */
export const BUG_REPORT_COOLDOWN_MS = 10 * 60_000;
const BUG_REPORT_SENT_KEY = "crisp-bug-report-sent-at";

// Fallback when localStorage is blocked (private mode, storage disabled): still no repeats this visit.
let lastBugReportAt = 0;

function bugReportSentAt() {
  try {
    return Math.max(lastBugReportAt, Number(localStorage.getItem(BUG_REPORT_SENT_KEY)) || 0);
  } catch {
    return lastBugReportAt;
  }
}

function markBugReportSent(at: number) {
  lastBugReportAt = at;
  try {
    localStorage.setItem(BUG_REPORT_SENT_KEY, String(at));
  } catch {}
}

function forgetBugReport() {
  lastBugReportAt = 0;
  try {
    localStorage.removeItem(BUG_REPORT_SENT_KEY);
  } catch {}
}

/**
 * Opens the Crisp chat with the current page attached for context, and sends the bug-report
 * opener unless one already went out in the last BUG_REPORT_COOLDOWN_MS. Repeated clicks
 * (double clicks, impatience, reloads, other tabs) then just reopen the same conversation,
 * where the person can type the details, instead of flooding it with identical openers.
 */
export function openBugReport() {
  crisp("set", "session:data", [[["page", window.location.href]]]);
  crisp("do", "chat:open");
  const now = Date.now();
  if (now - bugReportSentAt() < BUG_REPORT_COOLDOWN_MS) return;
  markBugReportSent(now);
  crisp("do", "message:send", ["text", BUG_REPORT_MESSAGE]);
}

/**
 * Crisp live chat (https://crisp.chat). Loads the widget once, then tells Crisp who the
 * signed-in user is, and resets the conversation when they sign out so the next person
 * on this browser doesn't see it.
 */
export function CrispChat({ websiteId, user }: { websiteId: string; user: { name: string; email: string | null } | null }) {
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (window.CRISP_WEBSITE_ID) return;
    window.$crisp ??= [];
    window.CRISP_WEBSITE_ID = websiteId;
    // Delta Force look: deep black is the dominant brand color. Crisp's SDK only takes named
    // colors and its "green" is a flat material green nothing like the neon #0FF796, so black.
    crisp("config", "color:theme", ["black"]);
    crisp("config", "locale", ["vi"]);
    const script = document.createElement("script");
    script.src = "https://client.crisp.chat/l.js";
    script.async = true;
    document.head.appendChild(script);
  }, [websiteId]);

  // Light or dark chatbox to match the site, following the header toggle and OS changes.
  useEffect(() => {
    const sync = () => crisp("config", "color:mode", [currentTheme()]);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);

  const name = user?.name;
  const email = user?.email;
  useEffect(() => {
    if (name) {
      crisp("set", "user:nickname", [name]);
      if (email) crisp("set", "user:email", [email]);
      wasSignedIn.current = true;
    } else if (wasSignedIn.current) {
      crisp("do", "session:reset");
      // A fresh conversation has no opener in it yet, so the next report may send one.
      forgetBugReport();
      wasSignedIn.current = false;
    }
  }, [name, email]);

  return <BugReportButton />;
}

/**
 * "Báo cáo lỗi" for everyone, signed in or not: a small button pinned bottom-left (Crisp's
 * chat bubble sits bottom-right). Icon only on phones.
 */
function BugReportButton() {
  return (
    <button
      type="button"
      onClick={openBugReport}
      aria-label="Báo cáo lỗi"
      title="Báo cáo lỗi"
      className="fixed bottom-5 left-5 z-30 flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-background px-3 text-sm font-medium shadow-lg sm:px-4"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* Bug */}
        <path d="M8 7V5a4 4 0 0 1 8 0v2" />
        <rect x="6" y="7" width="12" height="13" rx="6" />
        <path d="M12 12v8M3 13h3M18 13h3M4 8l2.5 1.5M20 8l-2.5 1.5M4 19l2.5-1.5M20 19l-2.5-1.5" />
      </svg>
      <span className="hidden sm:inline">Báo cáo lỗi</span>
    </button>
  );
}
