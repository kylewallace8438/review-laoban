"use client";

import { useActionState, useState, type ReactNode } from "react";
import { createReview, type FormState } from "@/app/actions";
import { BoosterPicker, type BoosterOption } from "@/components/booster-picker";
import { ProviderPicker } from "@/components/provider-picker";
import { SegmentedChoice, ToggleChip } from "@/components/choice";
import { Notice } from "@/components/notice";

type Props = {
  provider: { id: number; name: string; slug: string; status: string } | null;
  boosters: BoosterOption[];
  categories: { id: number; name: string }[];
  tags: { id: number; label: string; kind: "pro" | "con" }[];
  uploadsEnabled: boolean;
  maxImages: number;
  turnstile: ReactNode;
};

export function ReviewForm({ provider, boosters, categories, tags, uploadsEnabled, maxImages, turnstile }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(createReview, {});
  const [providerId, setProviderId] = useState<number | null>(provider?.id ?? null);

  return (
    <form action={formAction} className="space-y-4">
      <label className="block space-y-1">
        <span className="font-medium">Nơi cung cấp dịch vụ kéo</span>
        <ProviderPicker initial={provider} onSelect={(p) => setProviderId(p ? Number(p.id) : null)} />
      </label>

      <BoosterPicker
        key={providerId ?? "new"}
        providerId={providerId}
        initial={provider && providerId === provider.id ? boosters : null}
      />

      {!provider && categories.length > 0 && (
        <label className="block space-y-1">
          <span className="font-medium">Danh mục (khi tạo trang mới)</span>
          <select name="categoryId" className="input" defaultValue="">
            <option value="">Chọn danh mục</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block space-y-1">
        <span className="font-medium">Tiêu đề</span>
        <input name="title" required minLength={5} maxLength={150} className="input" placeholder="Tóm tắt trải nghiệm của bạn" />
      </label>

      <div className="flex flex-wrap gap-6">
        <label className="space-y-1">
          <span className="block font-medium">Chấm điểm</span>
          <select name="rating" className="input" defaultValue="5">
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {"★".repeat(n)} ({n})
              </option>
            ))}
          </select>
        </label>
        <fieldset className="space-y-1">
          <legend className="font-medium">Bạn có khuyên dùng?</legend>
          <SegmentedChoice
            name="recommend"
            defaultValue="yes"
            options={[
              { value: "yes", label: "Có", tone: "good" },
              { value: "no", label: "Không", tone: "bad" },
            ]}
          />
        </fieldset>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="font-medium text-good">Ưu điểm (mỗi dòng một ý)</span>
          <textarea name="pros" rows={4} className="input" />
        </label>
        <label className="block space-y-1">
          <span className="font-medium text-bad">Nhược điểm (mỗi dòng một ý)</span>
          <textarea name="cons" rows={4} className="input" />
        </label>
      </div>

      {tags.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="font-medium">Chọn nhanh</legend>
          {/* Pros first (green), then cons (red), each kind on its own row. */}
          {(["pro", "con"] as const).map((kind) => {
            const ofKind = tags.filter((t) => t.kind === kind);
            if (ofKind.length === 0) return null;
            return (
              <div key={kind} className="flex flex-wrap gap-2">
                {ofKind.map((t) => (
                  <ToggleChip key={t.id} name="tagIds" value={t.id} tone={kind === "pro" ? "good" : "bad"}>
                    {t.label}
                  </ToggleChip>
                ))}
              </div>
            );
          })}
        </fieldset>
      )}

      <label className="block space-y-1">
        <span className="font-medium">Chi tiết</span>
        <textarea name="body" rows={6} className="input" placeholder="Kể lại trải nghiệm: kéo map nào, bao lâu, giá bao nhiêu, kết quả ra sao…" />
      </label>

      {uploadsEnabled && (
        <label className="block space-y-1">
          <span className="font-medium">Hình ảnh (tối đa {maxImages})</span>
          <input type="file" name="images" accept="image/*" multiple className="block text-sm" />
        </label>
      )}

      {turnstile}

      {state.error && <Notice tone="error">{state.error}</Notice>}
      <button className="btn" disabled={pending}>
        {pending ? "Đang đăng…" : "Đăng review"}
      </button>
    </form>
  );
}
