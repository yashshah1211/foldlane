import { expect, test } from "@playwright/test";

test("insights filters actual spending, restores selections and opens the original sources",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Explore a shared lunch"}).click();
  await page.getByRole("button",{name:"Load shared lunch"}).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹5,199.99");
  await page.goto("/insights/");
  const comparison = page.getByRole("region",{name:"Spending comparison"});
  for (const amount of ["₹900.01","₹300.01","₹300.00"]) {
    await expect(comparison.getByText(amount,{exact:true})).toBeVisible();
  }

  const chooseDining = page.getByRole("button",{name:/^Dining/});
  await chooseDining.focus();
  await page.keyboard.press("Enter");
  await expect(chooseDining).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button",{name:/5 Dec 2026/}).click();
  await expect(page.getByRole("region",{name:"Dining entries"}).getByText("₹300.01",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"View transaction for Lake Café"}).click();
  await expect(page.getByRole("article",{name:"Original payment receipt"}).getByText("₹900.01",{exact:true})).toBeVisible();
  await page.goBack();
  await expect(chooseDining).toHaveAttribute("aria-pressed","true");
  await expect(page.getByRole("button",{name:/5 Dec 2026/})).toHaveAttribute("aria-pressed","true");
  const expenseLink=page.getByRole("link",{name:"View shared expense for Lake Café"});
  await expect(expenseLink).toHaveAttribute("href",/\/spaces\/detail\/\?id=weekend-table&expense=record-shared-lunch-\d+#expense-record-shared-lunch-/);
  await expenseLink.click();
  await expect(page).toHaveURL(/\/spaces\/detail\/\?id=weekend-table/);
  await expect(page.getByRole("heading",{name:"Weekend Table"})).toBeVisible();
  await page.goBack();

  await page.getByRole("button",{name:"Wallet outflow",exact:true}).click();
  await expect(page.getByRole("region",{name:"Wallet outflow entries"}).getByText("₹900.01",{exact:true})).toBeVisible();
  await page.getByLabel("Date range").selectOption("custom");
  await page.getByLabel("Start date").fill("2026-12-06");
  await page.getByLabel("End date").fill("2026-12-10");
  await expect(page.getByText("No wallet outflow in this date range.")).toBeVisible();
  await expect(comparison.getByText("₹0.00",{exact:true})).toHaveCount(2);
  await page.getByLabel("Start date").fill("2026-12-05");
  await page.getByLabel("End date").fill("2026-12-05");
  await expect(page.getByRole("region",{name:"Wallet outflow entries"}).getByText("₹900.01",{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("End date")).toHaveValue("2026-12-05");
  await expect(page.getByRole("button",{name:"Wallet outflow",exact:true})).toHaveAttribute("aria-pressed","true");
});
