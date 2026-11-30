import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/email-auth";

export const metadata: Metadata = { title: "Quên mật khẩu" };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-sm space-y-4 py-8">
      <h1 className="text-2xl font-bold">Quên mật khẩu</h1>
      <p className="text-sm text-muted">Nhập email đăng ký, chúng tôi sẽ gửi liên kết để đặt mật khẩu mới.</p>
      <ForgotPasswordForm />
    </div>
  );
}
