"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: { sitekey: string }) => string;
  remove: (id: string) => void;
  reset: (id?: string) => void;
};

// Cloudflare Turnstile (free bot check). Renders nothing when not configured.
// The widget adds a hidden `cf-turnstile-response` input to the surrounding form.
export function Turnstile() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
    if (!siteKey || !ref.current || !api) return;
    const id = api.render(ref.current, { sitekey: siteKey });
    return () => api.remove(id);
  }, [siteKey, loaded]);

  if (!siteKey) return null;
  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setLoaded(true)}
      />
      <div ref={ref} />
    </>
  );
}
