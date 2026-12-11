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

  await page.getByRole("button", { name: "Người Thử" }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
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
  await expect(page.getByText("Đã đặt mật khẩu mới", { exact: true })).toBeVisible();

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

test("signed-in users can switch light/dark theme and it is remembered", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const toggle = page.getByRole("button", { name: "Đổi giao diện sáng/tối" });
  await page.goto("/");
  await expect(toggle).toHaveCount(0);

  const email = uniqueEmail("theme");
  await signUp(page, { name: "Giao Diện", email, password });
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));
  await page.goto("/");

  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await background()).toBe("rgb(255, 255, 255)");

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background()).toBe("rgb(6, 14, 19)");
  // The sun turns half a revolution on each switch.
  await expect(toggle.locator("svg")).toHaveAttribute("style", /rotate\(180deg\)/);

  // Applied before paint on the next full load, from localStorage.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await background()).toBe("rgb(6, 14, 19)");
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await background()).toBe("rgb(255, 255, 255)");

  // A saved choice wins over the OS setting.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  expect(await background()).toBe("rgb(255, 255, 255)");
});

test("the email verification link always lands on the home page", async ({ page }) => {
  const email = uniqueEmail("verify-home");
  await page.goto("/write");
  await expect(page).toHaveURL("/sign-in?next=%2Fwrite");
  await page.getByRole("link", { name: "Tạo tài khoản" }).click();
  await expect(page).toHaveURL("/sign-up?next=%2Fwrite");

  // The sign-in page stays in the DOM (hidden) after the client-side navigation, so scope to the sign-up form.
  const form = page.locator("form").filter({ has: page.getByPlaceholder("Tên hiển thị") });
  await form.getByPlaceholder("Tên hiển thị").fill("Về Trang Chủ");
  await form.getByPlaceholder("Email").fill(email);
  await form.getByPlaceholder("Mật khẩu (ít nhất 8 ký tự)").fill(password);
  await form.getByPlaceholder("Nhập lại mật khẩu").fill(password);
  await form.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByText("Kiểm tra hộp thư của bạn")).toBeVisible();

  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("button", { name: "Đổi giao diện sáng/tối" })).toBeVisible();
});

test("clicking the avatar opens a menu with the account page and sign-out", async ({ page }) => {
  const email = uniqueEmail("menu");
  await signUp(page, { name: "Thực Đơn", email, password });
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));
  await page.goto("/");

  const avatar = page.getByRole("button", { name: "Thực Đơn" });
  const menu = page.getByRole("menu");
  await avatar.click();
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await avatar.click();
  await menu.getByRole("menuitem", { name: "Thông tin tài khoản" }).click();
  await expect(page).toHaveURL("/account");
  await expect(menu).toBeHidden();

  await avatar.click();
  await menu.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
});

test("Crisp chat knows the signed-in user, and 'Báo cáo lỗi' opens it with a bug-report message", async ({ page }) => {
  const queued = () => page.evaluate(() => JSON.stringify(window.$crisp ?? []));

  await page.goto("/");
  await expect.poll(() => page.evaluate(() => window.CRISP_WEBSITE_ID)).toBe("e2e-crisp-website");
  await expect(page.locator('script[src="https://client.crisp.chat/l.js"]')).toHaveCount(1);
  // Delta Force black, Vietnamese, and light/dark following the site.
  expect(await queued()).toContain('["config","color:theme",["black"]]');
  expect(await queued()).toContain('["config","locale",["vi"]]');
  expect(await queued()).toContain('["config","color:mode",["light"]]');

  // Guests can report a bug too.
  await page.getByRole("button", { name: "Báo cáo lỗi" }).click();
  expect(await queued()).toContain('["do","chat:open"]');
  expect(await queued()).toContain('["do","message:send",["text","Báo cáo lỗi Review Lão Bản"]]');

  // Clicking again, even after a reload, reopens the chat but doesn't repeat the message.
  const opens = async () => (await queued()).split('["do","chat:open"]').length - 1;
  const sends = async () => (await queued()).split('"message:send"').length - 1;
  await page.getByRole("button", { name: "Báo cáo lỗi" }).click();
  await page.getByRole("button", { name: "Báo cáo lỗi" }).click();
  expect(await opens()).toBe(3);
  expect(await sends()).toBe(1);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.CRISP_WEBSITE_ID)).toBe("e2e-crisp-website");
  await page.getByRole("button", { name: "Báo cáo lỗi" }).click();
  expect(await opens()).toBe(1);
  expect(await sends()).toBe(0);
  // Ten minutes later it may go out again.
  await page.evaluate(() => localStorage.setItem("crisp-bug-report-sent-at", String(Date.now() - 11 * 60_000)));
  await page.getByRole("button", { name: "Báo cáo lỗi" }).click();
  expect(await sends()).toBe(1);

  const email = uniqueEmail("crisp");
  await signUp(page, { name: "Hỗ Trợ", email, password });
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));
  await page.goto("/");
  await expect.poll(queued).toContain(`["set","user:email",["${email}"]]`);
  expect(await queued()).toContain('["set","user:nickname",["Hỗ Trợ"]]');

  await page.getByRole("button", { name: "Đổi giao diện sáng/tối" }).click();
  await expect.poll(queued).toContain('["config","color:mode",["dark"]]');

  // Signing out clears the conversation for whoever uses this browser next.
  await page.getByRole("button", { name: "Hỗ Trợ" }).click();
  await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
  await expect.poll(queued).toContain('["do","session:reset"]');
});
