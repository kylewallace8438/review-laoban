"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { createReview, type FormState } from "@/app/actions";
import { BoosterPicker, type BoosterOption } from "@/components/booster-picker";
import { ProviderPicker } from "@/components/provider-picker";
import { SegmentedChoice, ToggleChip } from "@/components/choice";
import { Notice } from "@/components/notice";
import { VerifiedBadge } from "@/components/verified-badge";

type Props = {
  provider: { id: number; name: string; slug: string; status: string } | null;
  boosters: BoosterOption[];
  /** Pages the user owns or staffs: they can't review these. */
  ownProviderIds: number[];
  categories: { id: number; name: string }[];
  tags: { id: number; label: string; kind: "pro" | "con" }[];
  uploadsEnabled: boolean;
  maxImages: number;
  turnstile: ReactNode;
};

export function ReviewForm({ provider, boosters, ownProviderIds, categories, tags, uploadsEnabled, maxImages, turnstile }: Props) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(createReview, {});
  // Coming from a provider page (/write?provider=…) the provider is fixed; otherwise the user picks or types one.
  const [pickedId, setPickedId] = useState<number | null>(null);
  const providerId = provider?.id ?? pickedId;
  const isOwnProvider = providerId !== null && ownProviderIds.includes(providerId);

  return (
    <form action={formAction} className="space-y-4">
      {provider ? (
        <div className="space-y-1">
          <span className="block font-medium">Nơi cung cấp dịch vụ kéo</span>
          <p className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-card px-3 py-2">
            <span className="font-semibold">{provider.name}</span>
            {provider.status === "verified" && <VerifiedBadge />}
          </p>
          <input type="hidden" name="providerId" value={provider.id} />
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="font-medium">Nơi cung cấp dịch vụ kéo</span>
          <ProviderPicker onSelect={(p) => setPickedId(p ? Number(p.id) : null)} />
        </label>
      )}

      {isOwnProvider && (
        <Notice tone="error" title="Đây là trang dịch vụ của bạn">
          Bạn không thể review dịch vụ của chính mình.{" "}
          {provider ? (
            <Link href="/write" className="underline">
              Viết review cho nơi khác
            </Link>
          ) : (
            "Hãy chọn nơi cung cấp khác."
          )}
        </Notice>
      )}

      <BoosterPicker
        key={providerId ?? "new"}
        providerId={providerId}
        initial={provider ? boosters : null}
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
      <button className="btn" disabled={pending || isOwnProvider}>
        {pending ? "Đang đăng…" : "Đăng review"}
      </button>
    </form>
  );
}
