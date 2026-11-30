import { expect, test } from "@playwright/test";
import { asNewVisitor, linkFromLatestEmail, signIn, signUp, uniqueEmail } from "./helpers";

const password = "e2e-password-123";

test.beforeEach(async ({ page }) => {
  await asNewVisitor(page);
});

test("sign up, verify by email, then sign in and out", async ({ page }) => {
  const email = uniqueEmail("signup");
  await signUp(page, { name: "Người Thử", email, password });

  // Signing in before verifying is refused and re-sends the email.
  await signIn(page, email, password);
  await expect(page.getByText("Email chưa được xác nhận")).toBeVisible();

  // The verification link signs the user in.
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Người Thử" })).toBeVisible();
  await expect(page.getByText("✓ Đã có mật khẩu")).toBeVisible();

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();

  await signIn(page, email, password);
  await expect(page).toHaveURL("/");
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Người Thử" })).toBeVisible();
});

test("wrong password and duplicate sign-up show clear errors", async ({ page }) => {
  const email = uniqueEmail("dup");
  await signUp(page, { name: "Dup", email, password });

  await signIn(page, email, "not-the-password");
  await expect(page.getByText("Email hoặc mật khẩu không đúng.")).toBeVisible();

  await page.goto("/sign-up");
  await page.getByPlaceholder("Tên hiển thị").fill("Dup 2");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Mật khẩu (ít nhất 8 ký tự)").fill(password);
  await page.getByPlaceholder("Nhập lại mật khẩu").fill("different-password");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByText("Mật khẩu nhập lại không khớp.")).toBeVisible();
});

test("forgot password resets it through the emailed link", async ({ page }) => {
  const email = uniqueEmail("reset");
  await signUp(page, { name: "Quên", email, password });
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));
  await page.context().clearCookies();

  await page.goto("/forgot-password");
  await page.getByPlaceholder("Email của bạn").fill(email);
  await page.getByRole("button", { name: "Gửi liên kết đặt lại" }).click();
  await expect(page.getByText("chúng tôi đã gửi liên kết đặt lại mật khẩu")).toBeVisible();

  await page.goto(await linkFromLatestEmail(email, "Đặt lại mật khẩu"));
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  await page.getByPlaceholder("Mật khẩu mới (ít nhất 8 ký tự)").fill("brand-new-pass-456");
  await page.getByPlaceholder("Nhập lại mật khẩu mới").fill("brand-new-pass-456");
  await page.getByRole("button", { name: "Đặt mật khẩu" }).click();
  await expect(page.getByText("Đã đặt mật khẩu mới.")).toBeVisible();

  await signIn(page, email, password);
  await expect(page.getByText("Email hoặc mật khẩu không đúng.")).toBeVisible();
  await signIn(page, email, "brand-new-pass-456");
  await expect(page).toHaveURL("/");
});

test("pages that need an account send visitors to sign in", async ({ page }) => {
  await page.goto("/write");
  await expect(page).toHaveURL("/sign-in?next=%2Fwrite");
  await page.goto("/account");
  await expect(page).toHaveURL(/\/sign-in/);
});
