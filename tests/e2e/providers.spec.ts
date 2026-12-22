import { expect, test } from "@playwright/test";
import { asNewVisitor, linkFromLatestEmail, signUp, uniqueEmail } from "./helpers";

const password = "e2e-password-123";

test("a carry business creates its own page and manages it while it waits for verification", async ({ page }) => {
  await asNewVisitor(page);
  const email = uniqueEmail("owner");
  await signUp(page, { name: "Chủ Team", email, password });
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));

  // The avatar menu leads to the provider area.
  await page.goto("/");
  await page.getByRole("button", { name: "Chủ Team" }).click();
  await page.getByRole("menuitem", { name: "Trang dịch vụ của tôi" }).click();
  await expect(page).toHaveURL("/nha-cung-cap");
  await expect(page.getByText("Bạn chưa có trang dịch vụ nào.")).toBeVisible();
  await page.getByRole("link", { name: "Tạo trang dịch vụ" }).click();

  const stamp = Date.now();
  const name = `Team Kéo Zero ${stamp}`;
  const form = page.locator("form").filter({ has: page.getByPlaceholder("Ví dụ: Team Kéo Đập Zero") });
  await form.getByPlaceholder("Ví dụ: Team Kéo Đập Zero").fill(name);
  // Contacts: one row to start, "Thêm liên hệ" adds another platform/value pair.
  await form.getByLabel("Nền tảng 1").fill("Zalo");
  await form.getByLabel("Thông tin liên hệ 1").fill("0900000000");
  await form.getByRole("button", { name: "+ Thêm liên hệ" }).click();
  await form.getByLabel("Nền tảng 2").fill("Discord");
  await form.getByLabel("Thông tin liên hệ 2").fill("teamzero#1234");
  // A price for the whole team, per match.
  await form.getByLabel("Giá", { exact: true }).fill("50k");
  await form.getByText("Theo trận", { exact: true }).click();
  await form.locator('textarea[name="servicesText"]').fill("Kéo Đập Zero, kéo rank");
  // No proof of ownership and no website field: the page is just created, pending.
  await expect(form.getByText("Cách xác minh")).toHaveCount(0);
  await expect(form.locator('input[name="website"]')).toHaveCount(0);
  await form.getByRole("button", { name: "Tạo trang dịch vụ" }).click();

  // Lands on the new page: pending, but the owner can already manage it.
  const slug = `team-keo-zero-${stamp}`;
  await expect(page).toHaveURL(`/p/${slug}?created=1`);
  await expect(page.getByText("Đã tạo trang dịch vụ", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name })).toContainText("Chờ xác minh");
  const contacts = page.getByRole("list", { name: "Liên hệ" });
  await expect(contacts.getByRole("listitem")).toHaveText(["Zalo: 0900000000", "Discord: teamzero#1234"]);
  await expect(page.getByText("50.000đ/trận")).toBeVisible();
  await page.getByRole("link", { name: "Sửa thông tin" }).click();
  await expect(page.getByRole("heading", { name: `Sửa thông tin: ${name}` })).toBeVisible();

  // The directory filters by price per match, and leaves it out of a per-hour filter.
  await page.goto("/dich-vu?gia=60k&don-vi=tran");
  await expect(page.getByRole("link", { name })).toBeVisible();
  await expect(page.locator("article, li").filter({ hasText: name }).first()).toContainText("50.000đ/trận");
  await page.goto("/dich-vu?gia=60k&don-vi=gio");
  await expect(page.getByRole("link", { name })).toHaveCount(0);

  // The hub lists it as pending.
  await page.goto("/nha-cung-cap");
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("Chờ xác minh");

  // One page per account: no create button, and the create page links back to their page instead of a form.
  await expect(page.getByRole("link", { name: "Tạo trang dịch vụ" })).toHaveCount(0);
  await page.goto("/nha-cung-cap/tao-trang");
  await expect(page.getByText("Mỗi tài khoản chỉ có 1 trang dịch vụ.")).toBeVisible();
  await expect(page.getByRole("link", { name: `Xem trang “${name}”` })).toBeVisible();

  // Another account can't reuse the name either; the error links to the existing page.
  await page.context().clearCookies();
  await asNewVisitor(page);
  const other = uniqueEmail("other-owner");
  await signUp(page, { name: "Chủ Team Khác", email: other, password });
  await page.goto(await linkFromLatestEmail(other, "Xác nhận email"));
  await page.goto("/nha-cung-cap/tao-trang");
  const again = page.locator("form").filter({ has: page.getByPlaceholder("Ví dụ: Team Kéo Đập Zero") });
  await again.getByPlaceholder("Ví dụ: Team Kéo Đập Zero").fill(name);
  await again.getByLabel("Nền tảng 1").fill("Zalo");
  await again.getByLabel("Thông tin liên hệ 1").fill("0911111111");
  await again.getByRole("button", { name: "Tạo trang dịch vụ" }).click();
  await expect(page.getByText("Đã có trang dịch vụ trùng tên.")).toBeVisible();
  await expect(page.getByRole("link", { name: `Xem trang “${name}”` })).toBeVisible();
});

test("visitors who are signed out are sent to sign up from the provider area", async ({ page }) => {
  await asNewVisitor(page);
  await page.goto("/nha-cung-cap");
  await page.getByRole("link", { name: "Đăng ký để tạo trang" }).click();
  await expect(page).toHaveURL("/sign-up?next=%2Fnha-cung-cap%2Ftao-trang");
  await page.goto("/nha-cung-cap/tao-trang");
  await expect(page).toHaveURL("/sign-in?next=%2Fnha-cung-cap%2Ftao-trang");
});
