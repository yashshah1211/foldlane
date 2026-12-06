import { expect, test, type Page } from "@playwright/test";

const space = "/spaces/detail/?id=weekend-table";

async function purchaseAndAttach(page: Page) {
  await page.goto("/");
  await page.getByRole("button",{name:"Send money"}).click();
  await page.getByLabel("Payment method").selectOption("merchant");
  await page.getByLabel("Amount in rupees").fill("900.01");
  await page.getByRole("button",{name:"Review payment"}).click();
  await page.getByRole("button",{name:"Confirm simulated payment"}).click();
  await page.getByRole("heading",{name:"Payment complete"}).waitFor();
  await page.goto(space);
  await page.getByRole("button",{name:"Attach payment"}).click();
  await page.getByRole("button",{name:"Review allocation"}).click();
  const checkout=page.getByRole("dialog");
  await expect(checkout.getByText("₹300.01",{exact:true})).toBeVisible();
  await expect(checkout.getByText("₹300.00",{exact:true})).toHaveCount(2);
  await checkout.getByRole("button",{name:"Confirm allocation"}).click();
  await expect(page.getByRole("article",{name:"Lake Café"})).toBeVisible();
}

test("space members can change while a custom peer-paid allocation and obligation remain",async({page})=>{
  await page.goto("/spaces/");
  await page.getByRole("button",{name:"Create space"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByLabel("Space name").fill("Weekend train");
  await dialog.getByRole("button",{name:"Create space"}).click();
  await expect(page).toHaveURL(/spaces\/detail\/\?id=/);
  await expect(page.getByRole("heading",{name:"Weekend train"})).toBeVisible();
  await page.getByRole("button",{name:"Create expense"}).click();
  await dialog.getByLabel("Expense name").fill("Train tickets");
  await dialog.getByLabel("Total in rupees").fill("10.01");
  await dialog.getByLabel("Category").selectOption("transport");
  await dialog.getByLabel("Split method").selectOption("custom");
  await dialog.getByLabel("Mira’s amount").fill("4.01");
  await dialog.getByLabel("Dev’s amount").fill("2.50");
  await dialog.getByLabel("Noor’s amount").fill("3.49");
  await dialog.getByRole("button",{name:"Review allocation"}).click();
  await expect(dialog.getByRole("alert")).toContainText("shares must add up");
  await dialog.getByLabel("Noor’s amount").fill("3.50");
  await dialog.getByRole("button",{name:"Review allocation"}).click();
  await dialog.getByRole("button",{name:"Confirm allocation"}).click();
  const expense=page.getByRole("article",{name:"Train tickets"});
  await expect(expense.getByText("Outside this wallet")).toBeVisible();
  await expect(page.getByRole("region",{name:"Space balances"})).toContainText("₹4.01");
  await page.getByRole("button",{name:"Manage participants"}).click();
  await dialog.getByLabel("Dev",{exact:true}).uncheck();
  await dialog.getByRole("button",{name:"Save participants"}).click();
  await expect(expense.getByText("Dev",{exact:true})).toBeVisible();
  await expense.getByRole("button",{name:"Pay your share"}).click();
  await dialog.getByRole("button",{name:"Confirm simulated settlement"}).click();
  await expect(expense.getByText("Settled",{exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(expense.getByText("₹4.01").first()).toBeVisible();
  await expect(page.getByRole("region",{name:"Space balances"}).getByText("₹0.00",{exact:true})).toHaveCount(2);
});

test("competing repayment reviews commit one partial credit and reject an overpayment",async({page,context})=>{
  await purchaseAndAttach(page);
  await page.getByRole("button",{name:"Attach payment"}).click();
  await expect(page.getByRole("dialog").getByRole("button",{name:"Review allocation"})).toBeDisabled();
  await page.getByRole("button",{name:"Close dialog"}).click();
  const second=await context.newPage();
  await second.goto(space);
  const firstReview=page.getByRole("dialog");
  const secondReview=second.getByRole("dialog");
  for (const tab of [page,second]) {
    await tab.getByRole("button",{name:"Repay Dev’s share"}).click();
    await tab.getByRole("dialog").getByLabel("Repayment amount in rupees").fill("100.00");
  }
  await Promise.all([firstReview,secondReview].map(form=>form.getByRole("button",{name:"Confirm simulated repayment"}).click()));
  await expect.poll(async()=>Number(await page.getByRole("link",{name:"Save from this repayment"}).count())+
    Number(await second.getByRole("link",{name:"Save from this repayment"}).count())).toBe(1);
  await second.close();
  await page.goto(space);
  const expense=page.getByRole("article",{name:"Lake Café"});
  await expect(expense.getByText("Partially settled",{exact:true})).toBeVisible();
  await expect(expense.getByText("₹100.00 paid · ₹200.00 remaining")).toBeVisible();
  await page.getByRole("button",{name:"Repay Dev’s share"}).click();
  await firstReview.getByLabel("Repayment amount in rupees").fill("200.01");
  await firstReview.getByRole("button",{name:"Confirm simulated repayment"}).click();
  await expect(firstReview.getByRole("alert")).toContainText("outstanding ₹200.00");
  await firstReview.getByLabel("Repayment amount in rupees").fill("200");
  await firstReview.getByRole("button",{name:"Confirm simulated repayment"}).click();
  await expect(page.getByRole("region",{name:"Space balances"})).toContainText("₹300.00");
  await page.goto("/");
  await expect(page.locator(".fl-balance")).toHaveText("₹5,399.99");
});
