"use client";

import { useActionState } from "react";
import { submitClaim, type FormState } from "@/app/actions";
import { ClaimMethodFields } from "@/components/claim-method-fields";
import { Notice } from "@/components/notice";

export function ClaimForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitClaim, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="slug" value={slug} />
      <ClaimMethodFields />
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <button className="btn" disabled={pending}>
        {pending ? "Đang gửi…" : "Gửi yêu cầu"}
      </button>
    </form>
  );
}
