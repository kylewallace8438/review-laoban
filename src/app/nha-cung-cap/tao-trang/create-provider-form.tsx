"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createProviderPage, type CreateProviderState } from "@/app/actions";
import { providerPath } from "@/lib/paths";
import { Notice } from "@/components/notice";
import { BasePriceFields, ContactFields } from "@/components/provider-fields";

export function CreateProviderForm() {
  const [state, action, pending] = useActionState<CreateProviderState, FormData>(createProviderPage, {});
  return (
    <form action={action} className="space-y-6">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Thông tin dịch vụ</h2>
        <label className="block space-y-1">
          <span className="font-medium">Tên dịch vụ</span>
          <input name="name" required minLength={2} maxLength={120} className="input" placeholder="Ví dụ: Team Kéo Đập Zero" />
        </label>
        <ContactFields />
        <BasePriceFields />
        <label className="block space-y-1">
          <span className="font-medium">Dịch vụ cung cấp</span>
          <textarea
            name="servicesText"
            rows={4}
            className="input"
            placeholder="Ví dụ: kéo Đập Zero, Brakkesh, Space City; kéo rank; nhận theo giờ hoặc theo trận"
          />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Giới thiệu</span>
          <textarea name="description" rows={3} className="input" />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Khu vực / server (mỗi dòng một nơi)</span>
          <textarea name="areas" rows={2} className="input" />
        </label>
      </section>

      <p className="text-sm text-muted">
        Trang hiện ngay sau khi tạo với nhãn “Chờ xác minh”. Quản trị viên sẽ xem xét và gắn huy hiệu “Đã xác minh”.
      </p>

      {state.error && (
        <Notice tone="error">
          {state.error}{" "}
          {state.existing && (
            <>
              <Link href={providerPath(state.existing.slug)} className="underline">
                Xem trang “{state.existing.name}”
              </Link>
              {state.existing.status === "unclaimed" && (
                <>
                  {" "}
                  hoặc{" "}
                  <Link href={`/claim/${state.existing.slug}`} className="underline">
                    xác minh đó là trang của bạn
                  </Link>
                </>
              )}
              . Nếu là dịch vụ khác, hãy đặt tên khác.
            </>
          )}
        </Notice>
      )}
      <button className="btn" disabled={pending}>
        {pending ? "Đang tạo…" : "Tạo trang dịch vụ"}
      </button>
    </form>
  );
}
