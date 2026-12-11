"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";

/** The signed-in user's avatar; clicking it opens a menu with the account page and sign-out. */
export function UserMenuButton({ name, image }: { name: string; image: string | null | undefined }) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Close on a click outside the menu or on Escape.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function signOut() {
    setSigningOut(true);
    await authClient.signOut();
    setOpen(false);
    setSigningOut(false);
    router.push("/");
    router.refresh();
  }

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={name}
        title={name}
        className="flex cursor-pointer rounded-full ring-accent/50 ring-offset-2 ring-offset-background transition hover:ring-2 focus-visible:ring-2 focus-visible:outline-none aria-expanded:ring-2"
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="h-8 w-8 rounded-full" />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-sm">{name.slice(0, 1)}</span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-2 w-52 rounded-xl border border-line bg-background py-1 text-sm shadow-lg"
        >
          <p className="truncate px-3 py-2 font-semibold">{name}</p>
          <div className="my-1 h-px bg-line" />
          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="block px-3 py-2 hover:bg-card"
          >
            Thông tin tài khoản
          </Link>
          {/* Highlighted in the brand green: the way in for carry businesses. */}
          <Link
            href="/nha-cung-cap"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mx-1 my-0.5 flex items-center gap-2 rounded-lg bg-accent/15 px-2 py-2 font-semibold text-accent-ink hover:bg-accent/25"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {/* Shop front */}
              <path d="M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6" />
            </svg>
            Trang dịch vụ của tôi
          </Link>

          <button
            type="button"
            role="menuitem"
            onClick={signOut}
            disabled={signingOut}
            className="block w-full cursor-pointer px-3 py-2 text-left text-bad hover:bg-bad/10 disabled:cursor-wait"
          >
            {signingOut ? "Đang đăng xuất…" : "Đăng xuất"}
          </button>
        </div>
      )}
    </div>
  );
}
