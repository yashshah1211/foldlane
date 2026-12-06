import { expect, test, type Page } from "@playwright/test";

function goalProgress(page: Page) {
  return page.getByRole("region", { name: "Goal progress" });
}

function wallet(page: Page) {
  return page.getByRole("complementary", { name: "Wallet breakdown" });
}

async function openContribution(page: Page, amount: string) {
  await page.getByRole("button", { name: "Add money" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount in rupees").fill(amount);
  await dialog.getByRole("button", { name: "Review contribution" }).click();
  return dialog;
}

test("goal target, contribution, withdrawal and explicit closure reconcile the wallet", async ({ page }) => {
  await page.goto("/goals/");
  await page.getByRole("button", { name: "Create goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Goal name").fill("Rail pass");
  await dialog.getByLabel("Target in rupees").fill("250.00");
  await dialog.getByLabel("Target date (optional)").fill("2027-01-12");
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await expect(goalProgress(page).getByRole("heading", { name: "Rail pass" })).toBeVisible();
  await expect(goalProgress(page).getByText("12 Jan 2027")).toBeVisible();

  await openContribution(page, "250.00");
  await dialog.getByRole("button", { name: "Confirm contribution" }).click();
  await expect(goalProgress(page).getByText("Target reached", { exact: false })).toBeVisible();
  await expect(goalProgress(page).getByRole("button", { name: "Add money" })).toBeDisabled();
  await expect(wallet(page)).toContainText("₹5,750.00");
  await expect(wallet(page)).toContainText("₹1,250.00");
  await expect(wallet(page)).toContainText("₹7,000.00");

  await page.getByRole("button", { name: "Edit goal" }).click();
  await dialog.getByLabel("Goal name").fill("Winter rail pass");
  await dialog.getByLabel("Target in rupees").fill("300.00");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(goalProgress(page).getByRole("heading", { name: "Winter rail pass" })).toBeVisible();

  await page.getByRole("button", { name: "Withdraw money" }).click();
  await dialog.getByLabel("Amount in rupees").fill("250.01");
  await dialog.getByRole("button", { name: "Review withdrawal" }).click();
  await expect(dialog.getByRole("alert")).toContainText("You can withdraw up to ₹250.00");
  await dialog.getByLabel("Amount in rupees").fill("50.00");
  await dialog.getByRole("button", { name: "Review withdrawal" }).click();
  await dialog.getByRole("button", { name: "Confirm withdrawal" }).click();
  await expect(wallet(page)).toContainText("₹5,800.00");

  await page.getByRole("button", { name: "Close goal" }).click();
  await expect(dialog.getByRole("button", { name: "Return funds and close" })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "Return ₹200.00 to available funds" }).check();
  await dialog.getByRole("button", { name: "Return funds and close" }).click();
  await expect(goalProgress(page)).toContainText("Closed");
  await expect(wallet(page)).toContainText("₹6,000.00");
  await expect(wallet(page)).toContainText("₹1,000.00");
  await expect(wallet(page)).toContainText("₹7,000.00");
  await expect(page.getByRole("region", { name: "Savings history" }).getByRole("link")).toHaveCount(3);

  await page.reload();
  await expect(goalProgress(page)).toContainText("Closed");
  await expect(page.getByRole("region", { name: "Savings history" }).getByRole("link")).toHaveCount(3);
  await page.goto("/goals/");
  await expect(page.getByRole("region", { name: "Closed goals" }).getByRole("link", { name: "Winter rail pass" })).toBeVisible();
});

test("two tabs compete for available funds without duplicating a confirmation", async ({ page, context }) => {
  await page.goto("/goals/");
  await page.getByRole("button", { name: "Create goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Goal name").fill("Deposit");
  await dialog.getByLabel("Target in rupees").fill("9000.00");
  await dialog.getByRole("button", { name: "Create goal" }).click();
  await expect(goalProgress(page).getByRole("heading", { name: "Deposit" })).toBeVisible();

  const other = await context.newPage();
  await other.goto(page.url());
  await openContribution(page, "6000.01");
  await expect(dialog.getByRole("alert")).toContainText("Insufficient available funds");
  await dialog.getByLabel("Amount in rupees").fill("4000.00");
  await dialog.getByRole("button", { name: "Review contribution" }).click();
  await openContribution(other, "4000.00");
  const confirmations = [page, other].map(tab => tab.getByRole("button", { name: "Confirm contribution" }));
  await Promise.all(confirmations.map(button => button.evaluate(element => {
    const confirm = element as HTMLButtonElement;
    confirm.click();
    confirm.click();
  })));
  await expect.poll(async () => {
    const failures = await Promise.all([page, other].map(tab =>
      tab.getByRole("dialog").getByRole("alert").filter({ hasText: "Insufficient available funds" }).count()));
    return failures.reduce((sum, count) => sum + count, 0);
  }).toBe(1);
  await page.reload();
  await expect(goalProgress(page)).toContainText("₹4,000.00");
  await expect(wallet(page)).toContainText("₹2,000.00");
  await expect(wallet(page)).toContainText("₹7,000.00");
  await expect(page.getByRole("region", { name: "Savings history" }).getByRole("link")).toHaveCount(1);
});
