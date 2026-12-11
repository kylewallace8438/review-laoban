import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { updateBooster, updateProviderProfile } from "@/app/actions";
import { formatPrice } from "@/lib/format";
import { findProviderBySlug, isProviderMember, listBoosters } from "@/lib/providers";
import { requireUser } from "@/lib/session";
import { Notice } from "@/components/notice";
import { BasePriceFields, ContactFields } from "@/components/provider-fields";
import { AddBoosterForm } from "./add-booster-form";

export default function EditProviderPage(props: PageProps<"/p/[slug]/edit">) {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải…</p>}>
      <EditForm {...props} />
    </Suspense>
  );
}

async function EditForm({ params, searchParams }: PageProps<"/p/[slug]/edit">) {
  const { slug } = await params;
  const { loi } = await searchParams;
  const user = await requireUser(`/p/${slug}/edit`);
  const provider = await findProviderBySlug(slug);
  if (!provider) notFound();
  if (!(await isProviderMember(provider.id, user.id))) redirect(`/p/${slug}`);
  const boosters = await listBoosters(provider.id);

  return (
    <div className="space-y-10">
      <form action={updateProviderProfile} className="space-y-4">
        <h1 className="text-2xl font-bold">Sửa thông tin: {provider.name}</h1>
        <input type="hidden" name="slug" value={provider.slug} />
        {loi === "gia" && <Notice tone="error">Giá không hợp lệ. Ví dụ: 120000 hoặc 120k. Thông tin chưa được lưu.</Notice>}
        <label className="block space-y-1">
          <span className="font-medium">Dịch vụ cung cấp</span>
          <textarea name="servicesText" rows={5} className="input" defaultValue={provider.servicesText ?? ""} placeholder="Ví dụ: kéo Đập Zero, Brakkesh, Space City; kéo rank; nhận theo giờ hoặc theo trận" />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Giới thiệu</span>
          <textarea name="description" rows={3} className="input" defaultValue={provider.description ?? ""} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Khu vực phục vụ (mỗi dòng một nơi)</span>
          <textarea name="areas" rows={3} className="input" defaultValue={provider.areas.join("\n")} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">Website</span>
          <input name="website" className="input" defaultValue={provider.website ?? ""} />
        </label>
        <ContactFields defaultContacts={provider.contacts} />
        <BasePriceFields price={provider.basePrice} unit={provider.basePriceUnit} />
        <p className="text-sm text-muted">Doanh nghiệp không thể sửa hoặc xóa review của người dùng, nhưng có thể trả lời chính thức trong từng review.</p>
        <button className="btn">Lưu</button>
      </form>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Người kéo</h2>
        <p className="text-sm text-muted">
          Giá theo giờ của từng người kéo hiện trên trang và dùng để tính khoảng giá. Xóa một người kéo chỉ ẩn họ khỏi danh
          sách; review cũ vẫn giữ tên.
        </p>
        {boosters.length === 0 && <p className="text-sm text-muted">Chưa có người kéo nào.</p>}
        <ul className="space-y-2">
          {boosters.map((b) => (
            <li key={b.id}>
              <form action={updateBooster} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-2">
                <input type="hidden" name="boosterId" value={b.id} />
                <input name="name" defaultValue={b.name} required minLength={2} maxLength={60} className="input flex-1" aria-label="Tên" />
                <input
                  name="pricePerHour"
                  defaultValue={b.pricePerHour ? String(b.pricePerHour) : ""}
                  inputMode="numeric"
                  placeholder="Giá/giờ"
                  className="input w-36"
                  aria-label="Giá mỗi giờ"
                />
                <span className="w-28 text-xs text-muted">{b.pricePerHour ? `${formatPrice(b.pricePerHour)}/giờ` : "chưa có giá"}</span>
                <button name="intent" value="save" className="btn-ghost text-sm">
                  Lưu
                </button>
                <button name="intent" value="remove" className="btn-ghost text-sm text-bad">
                  Xóa
                </button>
              </form>
            </li>
          ))}
        </ul>
        <AddBoosterForm slug={provider.slug} />
      </section>
    </div>
  );
}
