"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { Turnstile } from "./turnstile";

const ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Email hoặc mật khẩu không đúng.",
  EMAIL_NOT_VERIFIED: "Email chưa được xác nhận. Chúng tôi vừa gửi lại email xác nhận cho bạn.",
  USER_ALREADY_EXISTS: "Email này đã được đăng ký. Hãy đăng nhập hoặc dùng “Quên mật khẩu”.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Email này đã được đăng ký. Hãy đăng nhập hoặc dùng “Quên mật khẩu”.",
  PASSWORD_TOO_SHORT: "Mật khẩu phải có ít nhất 8 ký tự.",
  PASSWORD_TOO_LONG: "Mật khẩu quá dài.",
  INVALID_EMAIL: "Email không hợp lệ.",
  INVALID_TOKEN: "Liên kết đã hết hạn hoặc không hợp lệ. Hãy yêu cầu liên kết mới.",
  MISSING_RESPONSE: "Hãy hoàn thành bước xác minh chống spam.",
  VERIFICATION_FAILED: "Xác minh chống spam thất bại, thử lại.",
};

function errorText(error: { code?: string; message?: string; status?: number } | null) {
  if (!error) return null;
  if (error.status === 429) return "Bạn thử quá nhiều lần. Hãy đợi một lát.";
  return (error.code && ERRORS[error.code]) || error.message || "Đã có lỗi xảy ra.";
}

/** Reads the Turnstile token (when the widget is on the page) for Better Auth's captcha plugin. */
function captchaHeaders(form: HTMLFormElement): Record<string, string> {
  const token = new FormData(form).get("cf-turnstile-response");
  return typeof token === "string" && token ? { "x-captcha-response": token } : {};
}

function useFormStatus() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  return { pending, setPending, error, setError, done, setDone };
}

export function EmailSignInForm({ next }: { next: string }) {
  const router = useRouter();
  const s = useFormStatus();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    s.setPending(true);
    s.setError(null);
    const { error } = await authClient.signIn.email(
      {
        email: String(data.get("email")),
        password: String(data.get("password")),
        callbackURL: next,
      },
      { headers: captchaHeaders(form) },
    );
    s.setPending(false);
    if (error) {
      s.setError(errorText(error));
      (window as unknown as { turnstile?: { reset: () => void } }).turnstile?.reset();
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input name="email" type="email" required autoComplete="email" placeholder="Email" className="input" />
      <input name="password" type="password" required autoComplete="current-password" placeholder="Mật khẩu" className="input" />
      <Turnstile />
      {s.error && <p className="text-sm text-bad">{s.error}</p>}
      <button className="btn w-full justify-center" disabled={s.pending}>
        {s.pending ? "Đang đăng nhập…" : "Đăng nhập"}
      </button>
      <div className="flex justify-between text-sm">
        <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="underline">
          Tạo tài khoản
        </Link>
        <Link href="/forgot-password" className="text-muted underline">
          Quên mật khẩu?
        </Link>
      </div>
    </form>
  );
}

export function EmailSignUpForm({ next }: { next: string }) {
  const s = useFormStatus();
  const [email, setEmail] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (data.get("password") !== data.get("confirm")) {
      s.setError("Mật khẩu nhập lại không khớp.");
      return;
    }
    s.setPending(true);
    s.setError(null);
    const { error } = await authClient.signUp.email(
      {
        name: String(data.get("name")).trim(),
        email: String(data.get("email")).trim(),
        password: String(data.get("password")),
        // Where the verification link lands; the user is signed in by then.
        callbackURL: next,
      },
      { headers: captchaHeaders(form) },
    );
    s.setPending(false);
    if (error) {
      s.setError(errorText(error));
      (window as unknown as { turnstile?: { reset: () => void } }).turnstile?.reset();
      return;
    }
    setEmail(String(data.get("email")));
    s.setDone(true);
  }

  if (s.done) {
    return (
      <div className="space-y-2 rounded-xl border border-line p-4">
        <p className="font-semibold">Kiểm tra hộp thư của bạn</p>
        <p className="text-sm text-muted">
          Chúng tôi đã gửi liên kết xác nhận tới <span className="text-foreground">{email}</span>. Bấm vào liên kết để kích hoạt tài
          khoản. Nhớ kiểm tra cả thư mục Spam.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input name="name" required maxLength={60} autoComplete="name" placeholder="Tên hiển thị" className="input" />
      <input name="email" type="email" required autoComplete="email" placeholder="Email" className="input" />
      <input name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="Mật khẩu (ít nhất 8 ký tự)" className="input" />
      <input name="confirm" type="password" required minLength={8} autoComplete="new-password" placeholder="Nhập lại mật khẩu" className="input" />
      <Turnstile />
      {s.error && <p className="text-sm text-bad">{s.error}</p>}
      <button className="btn w-full justify-center" disabled={s.pending}>
        {s.pending ? "Đang tạo…" : "Tạo tài khoản"}
      </button>
      <p className="text-sm">
        Đã có tài khoản?{" "}
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const s = useFormStatus();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    s.setPending(true);
    s.setError(null);
    const { error } = await authClient.requestPasswordReset({
      email: String(data.get("email")).trim(),
      redirectTo: "/reset-password",
    });
    s.setPending(false);
    if (error) {
      s.setError(errorText(error));
      return;
    }
    s.setDone(true);
  }

  if (s.done) {
    return (
      <p className="rounded-xl border border-line p-4 text-sm">
        Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật khẩu. Hãy kiểm tra hộp thư (và thư mục Spam).
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input name="email" type="email" required autoComplete="email" placeholder="Email của bạn" className="input" />
      {s.error && <p className="text-sm text-bad">{s.error}</p>}
      <button className="btn w-full justify-center" disabled={s.pending}>
        {s.pending ? "Đang gửi…" : "Gửi liên kết đặt lại"}
      </button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const s = useFormStatus();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (data.get("password") !== data.get("confirm")) {
      s.setError("Mật khẩu nhập lại không khớp.");
      return;
    }
    s.setPending(true);
    s.setError(null);
    const { error } = await authClient.resetPassword({ newPassword: String(data.get("password")), token });
    s.setPending(false);
    if (error) {
      s.setError(errorText(error));
      return;
    }
    s.setDone(true);
  }

  if (s.done) {
    return (
      <p className="rounded-xl border border-line p-4 text-sm">
        Đã đặt mật khẩu mới.{" "}
        <Link href="/sign-in" className="underline">
          Đăng nhập
        </Link>
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="Mật khẩu mới (ít nhất 8 ký tự)" className="input" />
      <input name="confirm" type="password" required minLength={8} autoComplete="new-password" placeholder="Nhập lại mật khẩu mới" className="input" />
      {s.error && <p className="text-sm text-bad">{s.error}</p>}
      <button className="btn w-full justify-center" disabled={s.pending}>
        {s.pending ? "Đang lưu…" : "Đặt mật khẩu"}
      </button>
    </form>
  );
}

/** Lets a Google/Facebook user add a password: emails them a set-password link. */
export function CreatePasswordButton({ email }: { email: string }) {
  const [state, setState] = useState<"idle" | "pending" | "sent" | "error">("idle");
  if (state === "sent") return <span className="text-sm text-muted">Đã gửi liên kết tới {email}</span>;
  return (
    <button
      className="btn-ghost text-sm"
      disabled={state === "pending"}
      onClick={async () => {
        setState("pending");
        const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
        setState(error ? "error" : "sent");
      }}
    >
      {state === "error" ? "Thử lại" : state === "pending" ? "Đang gửi…" : "Tạo mật khẩu"}
    </button>
  );
}
