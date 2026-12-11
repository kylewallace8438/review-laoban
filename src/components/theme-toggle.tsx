"use client";

import { useLayoutEffect, useState } from "react";

const STORAGE_KEY = "theme";

/**
 * Runs in <head> before first paint so a saved theme never flashes the other one.
 * Without a saved choice the page follows the OS setting (see globals.css).
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

/** The theme the page shows: the saved choice, else the OS setting. */
export function currentTheme(): "light" | "dark" {
  const set = document.documentElement.getAttribute("data-theme");
  if (set === "light" || set === "dark") return set;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeToggle() {
  // Each switch turns the sun half a revolution further, always in the same direction.
  const [turns, setTurns] = useState(0);
  // React's dev Strict Mode remount clears attributes it doesn't own on <html>; put it back. No-op in production.
  useLayoutEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") document.documentElement.setAttribute("data-theme", saved);
  }, []);

  function toggle() {
    const next = currentTheme() === "dark" ? "light" : "dark";
    setTurns((t) => t + 1);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Đổi giao diện sáng/tối"
      title="Đổi giao diện sáng/tối"
      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-card"
    >
      {/* Sun drawn in the text color: dark on the light theme, white on the dark theme. */}
      <svg
        viewBox="0 0 24 24"
        style={{ transform: `rotate(${turns * 180}deg)` }}
        className="h-5 w-5 transition-transform duration-500 ease-out motion-reduce:transition-none"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none" />
        <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77" />
      </svg>
    </button>
  );
}
