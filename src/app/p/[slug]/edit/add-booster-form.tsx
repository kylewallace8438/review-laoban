"use client";

import { useActionState } from "react";
import { addBooster, type FormState } from "@/app/actions";
import { Notice } from "@/components/notice";

export function AddBoosterForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addBooster, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="slug" value={slug} />
      <input name="name" required minLength={2} maxLength={60} placeholder="Tên / nickname người kéo" className="input flex-1" />
      <input name="pricePerHour" inputMode="numeric" placeholder="Giá/giờ, vd 120k" className="input w-40" />
      <button className="btn" disabled={pending}>
        {pending ? "Đang thêm…" : "Thêm người kéo"}
      </button>
      {state.error && (
        <Notice tone="error" className="w-full">
          {state.error}
        </Notice>
      )}
    </form>
  );
}
