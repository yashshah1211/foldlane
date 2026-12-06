import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 850 } });

test("Home connects split amounts, the original receipt and savings on a phone", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore a shared lunch", exact: true }).click();
  await page.getByRole("button", { name: "Load shared lunch", exact: true }).click();
  const share = page.getByRole("region", { name: "Your share", exact: true });
  await expect(share.getByText("Your personal share", { exact: true }).locator("..").locator("dd")).toHaveText("₹300.01");
  await expect(share.getByText("Still owed to you", { exact: true }).locator("..").locator("dd")).toHaveText("₹300.00");
  const savings = page.getByRole("complementary", { name: "Savings and upcoming payments" });
  await expect(savings.getByRole("link", { name: /Trip fund.*24% of ₹5,000.00 saved/ })).toBeVisible();
  await savings.getByRole("link", { name: /Trip fund/ }).click();
  await expect(page.getByRole("region", { name: "Goal progress" })).toContainText("₹1,200.00");
  await page.goBack();
  await share.getByRole("link", { name: "See original receipt" }).click();
  await expect(page.getByRole("article", { name: "Original payment receipt" })).toContainText("₹900.01");
});

test("a phone keeps Activity search in view and opens filters by keyboard", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore a shared lunch", exact: true }).click();
  await page.getByRole("button", { name: "Load shared lunch", exact: true }).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹5,199.99");
  await page.goto("/activity/");
  const records = page.getByRole("region", { name: "Transaction records" });
  await expect(records.getByRole("link", { name: /Lake Café/ })).toBeVisible();
  const filters = page.getByRole("button", { name: /^Filters/ });
  await expect(page.getByLabel("Spending category")).toBeHidden();
  await filters.focus();
  await page.keyboard.press("Enter");
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await page.getByLabel("Spending category").selectOption("dining");
  await expect(records.getByRole("link", { name: /Lake Café/ })).toBeVisible();
  await filters.press("Enter");
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await expect(filters).toContainText("1");
  await expect(page.getByRole("searchbox", { name: "Search transactions" })).toBeVisible();
});
