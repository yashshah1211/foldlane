import { expect, test, type Page } from "@playwright/test";

const openingAvailable = "₹6,000.00";
const wallet = (page: Page) => page.locator(".fl-balance");
const dialog = (page: Page) => page.getByRole("dialog");
const ready = (page: Page) => page.getByRole("region", { name: "Ready for review" });
const upcoming = (page: Page) => page.getByRole("region", { name: "Upcoming" });
const history = (page: Page) => page.getByRole("region", { name: "Execution history" });
const comparison = (page: Page) => page.getByRole("region", { name: "Spending comparison" });

async function schedule(page: Page, amount: string, firstDue: string, recipient: string, cadence = "weekly") {
  await page.goto("/recurring/");
  await page.getByRole("button", { name: "Schedule a payment" }).click();
  await dialog(page).getByLabel("Recipient").selectOption(recipient);
  await dialog(page).getByLabel("Amount in rupees").fill(amount);
  await dialog(page).getByLabel("Frequency").selectOption(cadence);
  await dialog(page).getByLabel("First due date").fill(firstDue);
  await dialog(page).getByRole("button", { name: "Create schedule" }).click();
  await expect(page).toHaveURL(/\/recurring\/detail\/\?id=/);
  await expect(page.getByRole("region", { name: "Schedule details" })).toBeVisible();
  return page.url();
}

async function advanceDate(page: Page, days: string) {
  await page.getByRole("button", { name: "Advance demo date" }).click();
  await dialog(page).getByLabel("Days to advance").selectOption(days);
  await dialog(page).getByRole("button", { name: "Confirm date advance" }).click();
  await expect(page.getByRole("status")).toContainText("Demo date advanced");
}

test("a scheduled payment stays projected until due, then competing reviews commit one receipt", async ({ page, context }) => {
  const scheduleURL = await schedule(page, "120.01", "2026-12-06", "corner-books");
  await expect(ready(page)).toContainText("No payments are due");
  await expect(upcoming(page).getByText("₹120.01", { exact: true })).toHaveCount(5);
  await expect(page.getByRole("region", { name: "Recurring obligations" })).toContainText("₹600.05");
  await page.goto("/");
  await expect(wallet(page)).toHaveText(openingAvailable);
  await page.goto("/insights/");
  await expect(comparison(page).locator("dd")).toHaveText(["₹0.00", "₹0.00"]);
  await page.goto(scheduleURL);
  await advanceDate(page, "1");
  await expect(ready(page)).toContainText("Due today");

  await page.goto("/notifications/");
  const reminder = page.getByRole("article", { name: "Recurring payment due" });
  await expect(reminder).toHaveCount(1);
  const dueLink = reminder.getByRole("link", { name: "View details: Recurring payment due" });
  await expect(dueLink).toHaveAttribute("href", /\/recurring\/detail\/\?id=.*&occurrence=/);
  await dueLink.click();
  await expect(ready(page)).toContainText("₹120.01");

  const peer = await context.newPage();
  await peer.goto(page.url());
  for (const tab of [page, peer]) {
    await ready(tab).getByRole("button", { name: "Review payment" }).click();
    await expect(dialog(tab)).toContainText("₹5,879.99");
  }
  await Promise.all([page, peer].map(tab =>
    dialog(tab).getByRole("button", { name: "Confirm simulated payment" }).click()));
  const receiptLink = (tab: Page) => tab.getByRole("link", { name: "View payment receipt", exact: true });
  for (const tab of [page, peer]) {
    await expect(tab.getByRole("status")).toContainText("Recurring payment complete");
    await expect(receiptLink(tab)).toHaveAttribute("href", /\/activity\/detail\/\?id=record-/);
    await expect(history(tab).getByRole("link", { name: "View receipt", exact: true })).toHaveCount(1);
  }
  const receiptReference = await receiptLink(page).getAttribute("href");
  if (!receiptReference) throw new Error("The committed occurrence has no receipt reference.");
  await expect(receiptLink(peer)).toHaveAttribute("href", receiptReference);
  await expect(ready(page)).toContainText("No payments are due");
  await expect(upcoming(page).getByText("13 December 2026", { exact: true })).toBeAttached();
  await page.reload();
  await expect(history(page).getByRole("link", { name: "View receipt", exact: true })).toHaveAttribute("href", receiptReference);
  await history(page).getByRole("link", { name: "View receipt", exact: true }).click();
  const receipt = page.getByRole("article", { name: "Original payment receipt" });
  await expect(receipt).toContainText("₹120.01");
  await expect(receipt).toContainText("Corner Books");
  await expect(receipt.getByRole("button", { name: "Download PDF receipt" })).toBeVisible();
  await page.goto("/");
  await expect(wallet(page)).toHaveText("₹5,879.99");
  await page.goto("/insights/");
  await expect(comparison(page).locator("dd")).toHaveText(["₹120.01", "₹120.01"]);
  await page.goto("/activity/");
  await expect(page.getByRole("region", { name: "Transaction records" }).getByRole("link", { name: /Corner Books/ })).toHaveCount(1);
  await peer.close();
});

test("an unfunded due payment preserves spending and rewards and retries once after funding", async ({ page }) => {
  const scheduleURL = await schedule(page, "6000.01", "2026-12-05", "lake-cafe", "monthly");
  await ready(page).getByRole("button", { name: "Review payment" }).click();
  await dialog(page).getByRole("button", { name: "Confirm simulated payment" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("Insufficient available funds.");
  await dialog(page).getByRole("button", { name: "Close review" }).click();
  await expect(ready(page)).toContainText("Last attempt: Insufficient available funds.");
  await expect(history(page)).toContainText("Paid and cancelled occurrences will appear here");

  await page.goto("/activity/");
  const records = page.getByRole("region", { name: "Transaction records" });
  const cafeRecord = records.getByRole("link", { name: /Lake Café/ });
  await expect(cafeRecord).toHaveCount(1);
  await expect(cafeRecord).toContainText("Failed");
  await cafeRecord.click();
  await expect(page.getByText("This payment did not change your balance.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download PDF receipt" })).toHaveCount(0);

  await page.goto("/");
  await expect(wallet(page)).toHaveText(openingAvailable);
  await page.goto("/insights/");
  await expect(comparison(page).locator("dd")).toHaveText(["₹0.00", "₹0.00"]);
  await page.goto("/rewards/");
  await expect(page.getByRole("heading", { name: "No cashback earned yet" })).toBeVisible();
  await page.goto("/notifications/");
  const failure = page.getByRole("article", { name: "Recurring payment failed" });
  await expect(failure).toHaveCount(1);
  await expect(failure.getByRole("link")).toHaveAttribute("href", /\/recurring\/detail\/\?id=.*&occurrence=/);

  await page.goto("/");
  await page.getByRole("button", { name: "Receive money" }).click();
  await dialog(page).getByLabel("Demo sender").selectOption({ label: "Noor" });
  await dialog(page).getByLabel("Amount in rupees").fill("100.05");
  await dialog(page).getByRole("button", { name: "Review payment" }).click();
  await dialog(page).getByRole("button", { name: "Confirm simulated payment" }).click();
  await expect(dialog(page).getByRole("status")).toContainText("₹100.05 received");
  await dialog(page).getByRole("button", { name: "Close dialog" }).click();
  await expect(wallet(page)).toHaveText("₹6,100.05");

  await page.goto(scheduleURL);
  await ready(page).getByRole("button", { name: "Review retry" }).click();
  await dialog(page).getByRole("button", { name: "Confirm simulated payment" }).click();
  await expect(page.getByRole("status")).toContainText("Recurring payment complete");
  await expect(ready(page)).toContainText("No payments are due");
  await expect(history(page).getByRole("link", { name: "View receipt", exact: true })).toHaveCount(1);
  await page.goto("/");
  await expect(wallet(page)).toHaveText("₹100.04");
  await page.goto("/insights/");
  await expect(comparison(page).locator("dd")).toHaveText(["₹6,000.01", "₹6,000.01"]);
  await page.goto("/rewards/");
  await expect(page.getByRole("heading", { name: "No cashback earned yet" })).toBeVisible();
});

test("pause, resume, edit and cancellation preserve issued schedule terms", async ({ page }) => {
  await schedule(page, "150.00", "2026-12-05", "corner-books");
  await page.getByRole("button", { name: "Pause schedule" }).click();
  await dialog(page).getByRole("button", { name: "Confirm pause" }).click();
  await expect(page.getByRole("status")).toContainText("Schedule paused");
  await advanceDate(page, "7");
  await expect(ready(page).getByRole("listitem")).toHaveCount(1);
  await expect(ready(page)).toContainText("Overdue");
  await expect(upcoming(page)).toContainText("Nothing scheduled");
  await page.getByRole("button", { name: "Resume schedule" }).click();
  await dialog(page).getByRole("button", { name: "Confirm resume" }).click();
  await expect(upcoming(page).getByText("19 December 2026", { exact: true })).toBeAttached();
  await advanceDate(page, "7");
  await expect(ready(page).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Edit future payments" }).click();
  await dialog(page).getByLabel("Recipient").selectOption("lake-cafe");
  await dialog(page).getByLabel("Amount in rupees").fill("160.25");
  await dialog(page).getByLabel("Frequency").selectOption("monthly");
  await dialog(page).getByRole("button", { name: "Save future payments" }).click();
  await expect(page.getByRole("status")).toContainText("Future payments updated");
  await expect(ready(page).getByText("Corner Books", { exact: true })).toHaveCount(2);
  await expect(ready(page).getByText("₹150.00", { exact: true })).toHaveCount(2);
  await expect(upcoming(page)).toContainText("Lake Café");
  await expect(upcoming(page)).toContainText("₹160.25");
  await page.getByRole("button", { name: "Cancel schedule" }).click();
  await expect(dialog(page)).toContainText("closes unpaid occurrences");
  await dialog(page).getByRole("button", { name: "Confirm cancel" }).click();
  await expect(ready(page)).toContainText("No payments are due");
  await expect(upcoming(page)).toContainText("Nothing scheduled");
  await expect(history(page).getByText("Cancelled", { exact: true })).toHaveCount(2);
  await page.goto("/");
  await expect(wallet(page)).toHaveText(openingAvailable);
});
