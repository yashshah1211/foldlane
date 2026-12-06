import { expect, test, type Page } from "@playwright/test";

const inbox = "/notifications/";

function summary(page: Page) {
  return page.getByRole("region", { name: "Notification summary" }).getByRole("status");
}

function history(page: Page) {
  return page.getByRole("region", { name: "Notification history" });
}

async function reviewCafePayment(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Send money" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Payment method").selectOption("merchant");
  await dialog.getByLabel("Amount in rupees").fill("4000.00");
  await dialog.getByRole("button", { name: "Review payment", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Review payment" })).toBeVisible();
}

test("payment, failure and earned award notifications link to source records and stay read", async ({ page, context }) => {
  await page.goto("/");
  const banner = page.getByRole("banner");
  await banner.getByRole("link", { name: "Notifications", exact: true }).click();
  await expect(page).toHaveURL(/\/notifications\/$/);
  await expect(summary(page)).toHaveText("0 unread notifications");
  await expect(history(page).getByRole("heading", { name: "No notifications yet" })).toBeVisible();

  const other = await context.newPage();
  await reviewCafePayment(page);
  await reviewCafePayment(other);
  await page.getByRole("button", { name: "Confirm simulated payment" }).click();
  const receipt = page.getByRole("link", { name: "View receipt", exact: true });
  await expect(receipt).toBeVisible();
  const receiptHref = await receipt.getAttribute("href");
  expect(receiptHref).toBeTruthy();
  await other.getByRole("button", { name: "Confirm simulated payment" }).click();
  await expect(other.getByRole("dialog").getByRole("alert")).toContainText("Insufficient available funds");
  await other.close();

  await page.goto(inbox);
  await expect(summary(page)).toHaveText("3 unread notifications");
  await expect(banner.getByRole("link", { name: "Notifications, 3 unread", exact: true })).toBeVisible();
  await expect(history(page).getByRole("article")).toHaveCount(3);
  const category = history(page).getByRole("combobox", { name: "Category" });
  await category.selectOption("payments");
  const paymentNotices = history(page).getByRole("article");
  await expect(paymentNotices).toHaveCount(2);
  await expect(paymentNotices.first()).toHaveAccessibleName("Payment failed");
  const failed = history(page).getByRole("article", { name: "Payment failed" });
  const completed = paymentNotices.filter({ has: page.locator("a[href=" + JSON.stringify(receiptHref) + "]") });
  await expect(failed).toHaveCount(1);
  await expect(completed).toHaveCount(1);
  const failedHref = await failed.getByRole("link", { name: /^View details:/ }).getAttribute("href");
  expect(failedHref).toMatch(/^\/activity\/detail\/\?id=/);

  await failed.getByRole("button", { name: /^Mark as read:/ }).click();
  await expect(summary(page)).toHaveText("2 unread notifications");
  await history(page).getByRole("button", { name: "Unread", exact: true }).click();
  await expect(paymentNotices).toHaveCount(1);
  await completed.getByRole("link", { name: /^View details:/ }).click();
  await expect(page.getByRole("article", { name: "Original payment receipt" })).toContainText("₹4,000.00");

  await page.goto(inbox);
  await expect(summary(page)).toHaveText("2 unread notifications");
  await expect(failed.getByRole("button", { name: /^Mark as read:/ })).toHaveCount(0);
  await failed.getByRole("link", { name: /^View details:/ }).click();
  await expect(page.getByText("This payment did not change your balance.")).toBeVisible();
  await expect(page.getByText("Insufficient available funds.", { exact: true })).toBeVisible();

  await page.goto(inbox);
  await category.selectOption("rewards");
  const award = history(page).getByRole("article");
  await expect(award).toHaveCount(1);
  await award.getByRole("link", { name: /^View details:/ }).click();
  await expect(page.getByRole("region", { name: "Cashback overview" })).toContainText("₹10.00");

  await page.goto(inbox);
  await category.selectOption("rewards");
  await page.getByRole("button", { name: "Mark all as read", exact: true }).click();
  await expect(summary(page)).toHaveText("0 unread notifications");
  await page.reload();
  await expect(summary(page)).toHaveText("0 unread notifications");
  await expect(banner.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
  await expect(history(page).getByRole("article")).toHaveCount(3);
  await history(page).getByRole("button", { name: "Unread", exact: true }).click();
  await expect(history(page).getByRole("heading", { name: "You’re caught up" })).toBeVisible();
});

test("recurring reminder preference and read state persist and preserve the schedule link", async ({ page }) => {
  await page.goto("/recurring/");
  await page.getByRole("button", { name: "Schedule a payment" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Recipient").selectOption("corner-books");
  await dialog.getByLabel("Amount in rupees").fill("175.25");
  await dialog.getByLabel("First due date").fill("2026-12-05");
  await dialog.getByRole("button", { name: "Create schedule" }).click();
  await expect(page).toHaveURL(/\/recurring\/detail\/\?id=/);

  await page.goto(inbox);
  const reminders = page.getByRole("checkbox", { name: "Recurring reminders" });
  const due = history(page).getByRole("article");
  await expect(reminders).toBeChecked();
  await expect(summary(page)).toHaveText("1 unread notification");
  await expect(due).toContainText("Corner Books");
  await due.getByRole("button", { name: /^Mark as read:/ }).click();
  await expect(summary(page)).toHaveText("0 unread notifications");
  await reminders.click();
  await expect(reminders).not.toBeChecked();
  await expect(due).toHaveCount(0);

  await page.reload();
  await expect(reminders).not.toBeChecked();
  await expect(due).toHaveCount(0);
  await reminders.click();
  await expect(reminders).toBeChecked();
  await expect(due).toHaveCount(1);
  await expect(due.getByRole("button", { name: /^Mark as read:/ })).toHaveCount(0);

  await due.getByRole("link", { name: /^View details:/ }).click();
  await expect(page).toHaveURL(/\/recurring\/detail\/\?id=.*&occurrence=/);
  await expect(page.getByRole("region", { name: "Ready for review" })).toContainText("₹175.25");
});
