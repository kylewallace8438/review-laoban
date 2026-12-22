import Link from "next/link";
import { Notice } from "@/components/notice";
import { providerPath } from "@/lib/paths";

/** Shown instead of the create or claim form: each account has one provider page. */
export function OnePageNotice({ page }: { page: { name: string; slug: string } }) {
  return (
    <Notice tone="info" title="Bạn đã có trang dịch vụ">
      Mỗi tài khoản chỉ có 1 trang dịch vụ.{" "}
      <Link href={providerPath(page.slug)} className="underline">
        Xem trang “{page.name}”
      </Link>
      .
    </Notice>
  );
}
