"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

type Provider = "google" | "facebook" | "zalo";

const LABELS: Record<Provider, string> = {
  google: "Google",
  facebook: "Facebook",
  zalo: "Zalo",
};

export function SignInButtons({ providers, next }: { providers: Provider[]; next: string }) {
  const [pending, setPending] = useState<Provider | null>(null);
  if (providers.length === 0) {
    return <p className="text-sm text-bad">Chưa cấu hình nhà cung cấp đăng nhập nào (xem .env.example).</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {providers.map((p) => (
        <button
          key={p}
          className="btn-ghost justify-center"
          disabled={pending !== null}
          onClick={async () => {
            setPending(p);
            await authClient.signIn.social({ provider: p, callbackURL: next });
          }}
        >
          {pending === p ? "Đang chuyển hướng…" : `Tiếp tục với ${LABELS[p]}`}
        </button>
      ))}
    </div>
  );
}

export function LinkAccountButton({ provider }: { provider: Provider }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      className="btn-ghost text-sm"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await authClient.linkSocial({ provider, callbackURL: "/account" });
      }}
    >
      {pending ? "Đang chuyển hướng…" : `Liên kết ${LABELS[provider]}`}
    </button>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="btn-ghost text-sm"
      onClick={async () => {
        await authClient.signOut();
        router.push("/");
        router.refresh();
      }}
    >
      Đăng xuất
    </button>
  );
}

export { LABELS as PROVIDER_LABELS };
