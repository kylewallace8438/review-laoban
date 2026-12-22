import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/lib/session";
import { ThemeToggle } from "./theme-toggle";
import { UserMenuButton } from "./user-menu";

export function Header() {
  return (
    <header className="border-b border-line">
      {/* Mobile: name + buttons on one row, search below. lg+: three columns with search centered; both sides get the same minimum (room for the buttons) so it stays centered. */}
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto] items-center gap-x-3 gap-y-3 px-4 py-3 lg:grid-cols-[minmax(20rem,1fr)_minmax(0,28rem)_minmax(20rem,1fr)] lg:gap-x-6">
        <Link
          href="/"
          className="col-start-1 row-start-1 justify-self-start text-base font-bold whitespace-nowrap sm:text-lg"
        >
          Review Lão Bản
        </Link>
        <div className="col-span-2 row-start-2 flex items-center gap-3 lg:col-span-1 lg:col-start-2 lg:row-start-1">
          <form action="/search" role="search" className="flex-1">
            <input type="search" name="q" aria-label="Tìm kiếm" placeholder="Tìm nơi kéo, người kéo…" className="input" />
          </form>
          {/* Phones have no room for it in the top row, so it sits beside the search box. */}
          <Link href="/dich-vu" className="text-sm whitespace-nowrap hover:underline sm:hidden">
            Danh sách
          </Link>
        </div>
        <nav className="col-start-2 row-start-1 flex items-center justify-self-end gap-2 sm:gap-4 lg:col-start-3">
          <Link href="/dich-vu" className="hidden text-sm whitespace-nowrap hover:underline sm:inline">
            Danh sách
          </Link>
          <Link href="/write" className="btn px-3 text-sm whitespace-nowrap sm:px-4 sm:text-base">
            Viết review
          </Link>
          <Suspense fallback={<span className="w-8" />}>
            <UserMenu />
          </Suspense>
        </nav>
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
    <>
      <ThemeToggle />
      <UserMenuButton name={user.name} image={user.image} />
    </>
  );
}
