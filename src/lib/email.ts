// Transactional email through Resend's HTTP API (free tier: 3,000 emails/month).
// Without RESEND_API_KEY the email is printed to the server log instead (the
// end-to-end tests read verification and reset links from there).
const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM ?? "Review Lão Bản <no-reply@example.com>";

export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  if (!apiKey) {
    console.info(`[email] to=${to} subject="${subject}"\n${text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!res.ok) {
    throw new Error(`Email send failed (${res.status}): ${await res.text()}`);
  }
}

export function verificationEmail(name: string, url: string) {
  return {
    subject: "Xác nhận email của bạn",
    text: `Chào ${name},\n\nBấm vào liên kết sau để xác nhận email và kích hoạt tài khoản:\n${url}\n\nLiên kết có hiệu lực trong 1 giờ. Nếu bạn không đăng ký, hãy bỏ qua email này.`,
  };
}

export function resetPasswordEmail(name: string, url: string) {
  return {
    subject: "Đặt lại mật khẩu",
    text: `Chào ${name},\n\nBấm vào liên kết sau để đặt mật khẩu mới:\n${url}\n\nLiên kết có hiệu lực trong 1 giờ. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
  };
}
