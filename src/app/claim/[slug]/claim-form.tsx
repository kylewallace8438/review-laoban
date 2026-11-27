"use client";

import { useActionState } from "react";
import { submitClaim, type FormState } from "@/app/actions";

const METHODS = [
  { value: "email", label: "Email theo tên miền doanh nghiệp", hint: "Ví dụ: ban@ten-doanh-nghiep.vn" },
  { value: "dns", label: "Bản ghi DNS TXT trên tên miền", hint: "Nhập tên miền; quản trị viên sẽ gửi mã cần thêm" },
  { value: "social", label: "Trang Facebook / Zalo OA chính thức", hint: "Dán đường dẫn trang; quản trị viên sẽ nhắn tin xác nhận" },
  { value: "document", label: "Giấy phép kinh doanh", hint: "Nhập mã số doanh nghiệp; quản trị viên sẽ liên hệ để xem bản gốc" },
];

export function ClaimForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitClaim, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="slug" value={slug} />
      <fieldset className="space-y-2">
        <legend className="font-medium">Cách xác minh</legend>
        {METHODS.map((m, i) => (
          <label key={m.value} className="block rounded-lg border border-line p-3">
            <input type="radio" name="method" value={m.value} defaultChecked={i === 0} className="mr-2" />
            {m.label}
            <span className="block pl-5 text-xs text-muted">{m.hint}</span>
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1">
        <span className="font-medium">Bằng chứng</span>
        <textarea name="evidence" required rows={3} className="input" />
      </label>
      {state.error && <p className="text-sm text-bad">{state.error}</p>}
      <button className="btn" disabled={pending}>
        {pending ? "Đang gửi…" : "Gửi yêu cầu"}
      </button>
    </form>
  );
}
