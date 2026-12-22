import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { asNewVisitor, linkFromLatestEmail, signUp, uniqueEmail } from "./helpers";

test.beforeEach(async ({ page }) => {
  await asNewVisitor(page);
});

test("write a review for a new provider, then find it by searching without accents", async ({ page }) => {
  const email = uniqueEmail("review");
  await signUp(page, { name: "Reviewer", email, password: "e2e-password-123" });
  await page.goto(await linkFromLatestEmail(email, "Xác nhận email"));

  const stamp = Date.now();
  const provider = `Điện lạnh Thử Nghiệm ${stamp}`;
  await page.goto("/write");
  await page.getByPlaceholder(/Tên nơi cung cấp/).fill(provider);
  await expect(page.getByText("Chưa có trong hệ thống: sẽ tạo trang mới.")).toBeVisible();
  // A new provider has no boosters yet: add the one who did the carry, with their price.
  await page.locator("fieldset", { hasText: "Người kéo" }).locator("select").selectOption("new");
  await page.getByPlaceholder("Tên / nickname người kéo").fill("Hưng Bắn Tỉa");
  await page.getByPlaceholder(/Giá\/giờ, vd 120k/).fill("120k");
  await page.getByPlaceholder("Tóm tắt trải nghiệm của bạn").fill("Thợ đến đúng giờ, nạp gas nhanh");
  await page.locator('select[name="rating"]').selectOption("4");
  await page.locator('textarea[name="pros"]').fill("Đúng giờ\nGiá hợp lý");
  await page.locator('textarea[name="cons"]').fill("Bảo hành chậm");
  await page.locator('textarea[name="body"]').fill("Gọi buổi sáng, chiều có thợ.");
  await page.getByRole("button", { name: "Đăng review" }).click();

  // Lands on the new review at a readable URL: provider slug + review slug, no ids.
  await expect(page).toHaveURL(`/p/dien-lanh-thu-nghiem-${stamp}/tho-den-dung-gio-nap-gas-nhanh`);
  await expect(page.getByRole("heading", { name: "Thợ đến đúng giờ, nạp gas nhanh" })).toBeVisible();
  await expect(page.getByText("+ Đúng giờ")).toBeVisible();
  await expect(page.getByText("Người kéo: Hưng Bắn Tỉa · 120.000đ/giờ")).toBeVisible();
  await expect(page.getByText("− Bảo hành chậm")).toBeVisible();

  // Comment and mark helpful.
  await page.getByPlaceholder("Viết bình luận…").fill("Cập nhật: đã bảo hành xong.");
  await page.getByRole("button", { name: "Gửi" }).last().click();
  await expect(page.getByText("Cập nhật: đã bảo hành xong.")).toBeVisible();
  await page.getByRole("button", { name: /Hữu ích/ }).click();
  await expect(page.getByRole("button", { name: /Đã thấy hữu ích \(1\)/ })).toBeVisible();

  // The provider page was created and shows the stats.
  await page.getByRole("link", { name: provider }).click();
  await expect(page.getByRole("heading", { name: new RegExp(provider) })).toBeVisible();
  await expect(page.getByText("★ 4.0 · 1 review · 100% nên dùng")).toBeVisible();
  await expect(page).toHaveURL(`/p/dien-lanh-thu-nghiem-${stamp}`);
  await expect(page.getByText("120.000đ/giờ").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Người kéo (1)" })).toBeVisible();
  // No claim link on provider pages.
  await expect(page.getByRole("link", { name: "Đây là doanh nghiệp của bạn?" })).toHaveCount(0);

  // "Viết review" from the provider page fixes the provider: shown by name, no field to change it.
  await page.locator("main").getByRole("link", { name: "Viết review" }).click();
  await expect(page).toHaveURL(`/write?provider=dien-lanh-thu-nghiem-${stamp}`);
  await expect(page.getByRole("heading", { name: "Viết review" })).toBeVisible();
  await expect(page.locator("form").getByText(provider, { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder(/Tên nơi cung cấp/)).toHaveCount(0);
  await page.getByPlaceholder("Tóm tắt trải nghiệm của bạn").fill("Lần hai vẫn ổn");
  await page.getByRole("button", { name: "Đăng review" }).click();
  await expect(page).toHaveURL(`/p/dien-lanh-thu-nghiem-${stamp}/lan-hai-van-on`);

  // Search without accents finds both the provider and the review.
  await page.goto("/search?q=dien%20lanh%20thu%20nghiem");
  await expect(page.getByRole("link", { name: provider }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Thợ đến đúng giờ, nạp gas nhanh" })).toBeVisible();
});

test("old links keep working after a provider page is merged into another", async ({ page }) => {
  const sql = postgres(process.env.E2E_DATABASE_URL!, { max: 1 });
  const stamp = Date.now();
  const [u] = await sql`INSERT INTO "user" (name, email, email_verified) VALUES ('Merge', ${`merge-${stamp}@test.local`}, true) RETURNING id`;
  const [dup] = await sql`INSERT INTO providers (name, slug) VALUES ('Viettel cũ', ${`viettel-cu-${stamp}`}) RETURNING id`;
  const [main] = await sql`INSERT INTO providers (name, slug) VALUES ('Viettel', ${`viettel-${stamp}`}) RETURNING id`;
  await sql`INSERT INTO posts (provider_id, user_id, title, slug, rating, recommend)
            VALUES (${main.id}, ${u.id}, 'Mạng ổn', ${`mang-on-${stamp}`}, 4, true)`;
  await sql`UPDATE providers SET merged_into_id = ${main.id} WHERE id = ${dup.id}`;
  await sql.end();

  // A review link that still uses the old provider slug lands on the canonical URL.
  await page.goto(`/p/viettel-cu-${stamp}/mang-on-${stamp}`);
  await expect(page).toHaveURL(`/p/viettel-${stamp}/mang-on-${stamp}`);
  await expect(page.getByRole("heading", { name: "Mạng ổn" })).toBeVisible();

  // So does the old provider page.
  await page.goto(`/p/viettel-cu-${stamp}`);
  await expect(page).toHaveURL(`/p/viettel-${stamp}`);
});
