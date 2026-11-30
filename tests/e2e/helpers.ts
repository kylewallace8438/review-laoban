import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

const SERVER_LOG = process.env.E2E_SERVER_LOG ?? ".e2e/server.log";

/**
 * Auth endpoints are rate limited per visitor IP (CF-Connecting-IP in production).
 * Give each test its own address so tests don't use up each other's attempts.
 */
export async function asNewVisitor(page: Page) {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": `10.${octet()}.${octet()}.${octet()}` });
}

export function uniqueEmail(label: string) {
  return `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.local`;
}

/**
 * Waits for the newest email to `to` with a matching subject and returns the first
 * link in it. Without RESEND_API_KEY the server prints each email to its log as
 * `[email] to=<address> subject="<subject>"` followed by the body.
 */
export async function linkFromLatestEmail(to: string, subject: string) {
  let link: string | undefined;
  await expect
    .poll(
      () => {
        const log = readFileSync(SERVER_LOG, "utf8");
        const blocks = log.split("[email] ").filter((b) => b.startsWith(`to=${to} subject="${subject}`));
        link = blocks.at(-1)?.match(/https?:\/\/\S+/)?.[0];
        return link ?? null;
      },
      { message: `email "${subject}" to ${to} in ${SERVER_LOG}`, timeout: 15_000 },
    )
    .not.toBeNull();
  return link!;
}

export async function signUp(page: Page, { name, email, password }: { name: string; email: string; password: string }) {
  await page.goto("/sign-up");
  await page.getByPlaceholder("Tên hiển thị").fill(name);
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Mật khẩu (ít nhất 8 ký tự)").fill(password);
  await page.getByPlaceholder("Nhập lại mật khẩu").fill(password);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByText("Kiểm tra hộp thư của bạn")).toBeVisible();
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}
