import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/lib/session";

export function Header() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        <Link href="/" className="font-bold whitespace-nowrap">
          Review Lão Bản
        </Link>
        <form action="/search" className="flex-1">
          <input name="q" placeholder="Tìm nơi kéo, người kéo…" className="input" />
        </form>
        <Link href="/dich-vu" className="text-sm whitespace-nowrap hover:underline">
          Danh sách
        </Link>
        <Link href="/write" className="btn whitespace-nowrap">
          Viết review
        </Link>
        <Suspense fallback={<span className="w-8" />}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}

async function UserMenu() {
  const session = await getSession();
  if (!session) {
    return (
      <Link href="/sign-in" className="text-sm whitespace-nowrap underline">
        Đăng nhập
      </Link>
    );
  }
  const { user } = session;
  return (
    <Link href="/account" title={user.name} className="shrink-0">
      {user.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.image} alt="" className="h-8 w-8 rounded-full" />
      ) : (
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-card text-sm">
          {user.name.slice(0, 1)}
        </span>
      )}
    </Link>
  );
}
