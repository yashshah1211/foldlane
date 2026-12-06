import { expect, test, type Page } from "@playwright/test";

const rewards = "/rewards/";

function cashback(page: Page, label: "Ready to claim" | "Credited to wallet") {
  const overview = page.getByRole("region", { name: "Cashback overview" });
  return overview.locator("dl div").filter({ has: page.getByRole("term").filter({ hasText: label }) }).getByRole("definition");
}

async function confirmPayment(page: Page, amount: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount in rupees").fill(amount);
  await dialog.getByRole("button", { name: "Review payment" }).click();
  await dialog.getByRole("button", { name: "Confirm simulated payment" }).click();
  await expect(dialog.getByRole("heading", { name: "Payment complete" })).toBeVisible();
  return dialog;
}

test("eligible cashback reconciles the wallet once through competing claim reviews", async ({ page, context }) => {
  await page.goto(rewards);
  const offer = page.getByRole("region", { name: "Lake Café cashback" });
  await expect(offer).toContainText("1%");
  await expect(offer).toContainText("₹100.00");
  await expect(offer).toContainText("₹10.00");
  await expect(offer).toContainText("11 Dec 2026 IST");

  await offer.getByRole("link", { name: "Pay Lake Café" }).click();
  await expect(page.getByLabel("Payment method")).toHaveValue("merchant");
  const paid = await confirmPayment(page, "900.01");
  await expect(paid.getByText("₹5,099.99", { exact: true })).toBeVisible();
  const receipt = paid.getByRole("link", { name: "View receipt" });
  const receiptURL = await receipt.getAttribute("href");
  if (!receiptURL) throw new Error("The café payment must have an original receipt URL.");
  await receipt.click();
  const original = page.getByRole("article", { name: "Original payment receipt" });
  await expect(original).toContainText("₹900.01");
  await page.goto("/");
  await expect(page.locator(".fl-balance")).toHaveText("₹5,099.99");

  await page.goto(rewards);
  const history = page.getByRole("region", { name: "Reward history" });
  const award = history.getByRole("article", { name: "Lake Café cashback" });
  await expect(award).toHaveCount(1);
  await expect(award.getByRole("link", { name: "Original payment receipt" })).toHaveAttribute("href", receiptURL);
  await expect(cashback(page, "Ready to claim")).toHaveText("₹9.00");
  await expect(cashback(page, "Credited to wallet")).toHaveText("₹0.00");

  const other = await context.newPage();
  await other.goto(rewards);
  const tabs = [page, other];
  const claimReview = (tab: Page) => tab.getByRole("dialog", { name: "Claim cashback" });
  for (const tab of tabs) {
    await tab.getByRole("button", { name: "Claim ₹9.00" }).click();
    await expect(claimReview(tab).getByText("₹9.00", { exact: true })).toBeVisible();
  }
  await Promise.all(tabs.map(tab => claimReview(tab).getByRole("button", { name: "Confirm cashback claim" }).evaluate(element => {
    const button = element as HTMLButtonElement;
    button.click();
    button.click();
  })));
  for (const tab of tabs) {
    await expect(claimReview(tab)).toBeHidden();
    await expect(tab.getByRole("status")).toContainText("₹9.00 cashback is in your wallet.");
    await expect(cashback(tab, "Ready to claim")).toHaveText("₹0.00");
    await expect(cashback(tab, "Credited to wallet")).toHaveText("₹9.00");
  }
  const credit = page.getByRole("link", { name: "View cashback credit" });
  const creditURL = await credit.getAttribute("href");
  if (!creditURL) throw new Error("The claimed reward must have a credit URL.");
  await expect(other.getByRole("link", { name: "View cashback credit" })).toHaveAttribute("href", creditURL);

  await page.goto("/");
  await expect(page.locator(".fl-balance")).toHaveText("₹5,108.99");
  await page.goto("/activity/");
  const recordedCredit = page.getByRole("region", { name: "Transaction records" }).getByRole("link", { name: /^Cashback/ });
  await expect(recordedCredit).toHaveCount(1);
  await expect(recordedCredit).toHaveAttribute("href", creditURL);
  await expect(recordedCredit).toContainText("+₹9.00");
  await recordedCredit.click();
  await page.getByRole("link", { name: "View eligible payment" }).click();
  await expect(original).toContainText("₹900.01");

  await page.goto("/insights/");
  const comparison = page.getByRole("region", { name: "Spending comparison" });
  await expect(comparison.getByText("₹900.01", { exact: true })).toHaveCount(2);
  await expect(comparison.getByText("₹9.00", { exact: true })).toHaveCount(0);
  await page.goto(rewards + "?award=cafe-week-one");
  await expect(award).toHaveAttribute("data-selected", "true");
  await expect(cashback(page, "Credited to wallet")).toHaveText("₹9.00");
  await expect(page.getByRole("button", { name: "Claim ₹9.00" })).toHaveCount(0);
});

test("a below-minimum merchant purchase and a contact payment earn no reward", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Send money" }).click();
  await page.getByLabel("Payment method").selectOption("merchant");
  const belowMinimum = await confirmPayment(page, "99.99");
  await belowMinimum.getByRole("button", { name: "Return home" }).click();
  await page.getByRole("button", { name: "Send money" }).click();
  await page.getByLabel("Payment method").selectOption("contact");
  const transfer = await confirmPayment(page, "100.00");
  await transfer.getByRole("button", { name: "Return home" }).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹5,800.01");

  await page.goto(rewards);
  await expect(page.getByRole("heading", { name: "No cashback earned yet" })).toBeVisible();
  await expect(cashback(page, "Ready to claim")).toHaveText("₹0.00");
  await expect(cashback(page, "Credited to wallet")).toHaveText("₹0.00");
  await expect(page.getByRole("link", { name: "Pay Lake Café" })).toBeVisible();
});
