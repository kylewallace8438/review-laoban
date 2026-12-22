import { ChoiceCard } from "./choice";

const METHODS = [
  { value: "email", label: "Email theo tên miền doanh nghiệp", hint: "Ví dụ: ban@ten-doanh-nghiep.vn" },
  { value: "dns", label: "Bản ghi DNS TXT trên tên miền", hint: "Nhập tên miền; quản trị viên sẽ gửi mã cần thêm" },
  { value: "social", label: "Trang Facebook / Zalo OA chính thức", hint: "Dán đường dẫn trang; quản trị viên sẽ nhắn tin xác nhận" },
  { value: "document", label: "Giấy phép kinh doanh", hint: "Nhập mã số doanh nghiệp; quản trị viên sẽ liên hệ để xem bản gốc" },
];

/** How the owner proves the business is theirs: posted as `method` and `evidence`, read by submitClaim and createProviderPage. */
export function ClaimMethodFields() {
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="font-medium">Cách xác minh</legend>
        {METHODS.map((m, i) => (
          <ChoiceCard key={m.value} name="method" value={m.value} defaultChecked={i === 0} title={m.label} hint={m.hint} />
        ))}
      </fieldset>
      <label className="block space-y-1">
        <span className="font-medium">Bằng chứng</span>
        <textarea name="evidence" required rows={3} className="input" />
      </label>
    </>
  );
}
