import { chromium, expect, test, type Page } from "@playwright/test";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const baseURL = "http://127.0.0.1:4317";

function amount(page: Page, region: string, label: string) {
  return page.getByRole("region",{name:region}).locator("dl div").filter({
    has:page.getByText(label,{exact:true}),
  }).locator("dd");
}

test("PAY-04 live signature reconciles all six surfaces across a browser restart",async({},info)=>{
  test.setTimeout(100000);
  const path=await mkdtemp(join(tmpdir(),"foldlane-pay04-"));
  const record=process.env.FOLDLANE_RECORD==="1";
  const emulate={
    baseURL,
    viewport:{width:1024,height:900},
    ...(record ? {recordVideo:{dir:info.outputPath("video"),size:{width:1024,height:900}}} : {}),
  };
  let browser=await chromium.launchPersistentContext(path,emulate);
  const observed: Record<string,{expected:string;observed:string}> = {};
  async function verify(locator: ReturnType<Page["locator"]>, key: string, expected: string) {
    await expect(locator).toHaveText(expected);
    observed[key]={expected,observed:(await locator.textContent())!.trim()};
  }
  async function scene() {
    if (record) await new Promise(resolve=>setTimeout(resolve,1300));
  }
  try {
    let page=await browser.newPage();
    const videoPath=await page.video()?.path();
    await page.goto("/");
    await verify(page.locator(".fl-balance"),"opening available","₹6,000.00");
    await verify(page.locator(".fl-balance-breakdown dd").nth(0),"opening reserved","₹1,000.00");
    await verify(page.locator(".fl-balance-breakdown dd").nth(1),"opening total","₹7,000.00");
    await verify(amount(page,"Your share","Personal spending"),"opening personal","₹0.00");
    await verify(amount(page,"Your share","Still owed to you"),"opening owed","₹0.00");
    await scene();
    await page.getByRole("button",{name:"Send money"}).click();
    await page.getByLabel("Payment method").selectOption("merchant");
    await page.getByLabel("Amount in rupees").fill("900.01");
    await page.getByRole("button",{name:"Review payment"}).click();
    await scene();
    await page.getByRole("button",{name:"Confirm simulated payment"}).click();
    const paid=page.getByRole("dialog");
    await verify(paid.getByText("₹5,099.99",{exact:true}),"after payment available","₹5,099.99");
    const receiptURL=await paid.getByRole("link",{name:"View receipt"}).getAttribute("href");
    if (!receiptURL) throw new Error("A committed café payment must expose its receipt.");
    const original=await browser.newPage();
    await original.goto(receiptURL);
    await verify(original.getByRole("article",{name:"Original payment receipt"}).locator(".fl-detail-amount"),"after payment original","₹900.01");
    await original.close();
    await scene();
    await paid.getByRole("link",{name:"Split this payment"}).click();
    await page.getByRole("button",{name:"Review allocation"}).click();
    const review=page.getByRole("dialog");
    for (const [person, expected] of [["Mira (you)","₹300.01"],["Dev","₹300.00"],["Noor","₹300.00"]] as const) {
      await verify(review.locator("dl div").filter({has:page.getByText(person,{exact:true})}).locator("dd"),"split preview "+person,expected);
    }
    await scene();
    await review.getByRole("button",{name:"Confirm allocation"}).click();
    const ticket=page.getByRole("article",{name:"Lake Café"});
    await expect(ticket).toBeVisible();
    const spaceURL=page.url();
    await verify(ticket.getByText("₹600.00",{exact:true}).last(),"after split owed","₹600.00");
    await verify(ticket.getByText("₹300.01",{exact:true}).first(),"after split personal","₹300.01");
    await scene();
    await page.goto("/");
    await verify(page.locator(".fl-balance"),"after split available","₹5,099.99");
    await page.goto(spaceURL);
    await ticket.getByRole("button",{name:"Repay Dev’s share"}).click();
    await expect(page.getByLabel("Repayment amount in rupees")).toHaveValue("300.00");
    await page.getByRole("button",{name:"Confirm simulated repayment"}).click();
    const save=page.getByRole("link",{name:"Save from this repayment",exact:true});
    await expect(save).toBeVisible();
    const saveURL=await save.getAttribute("href");
    if (!saveURL) throw new Error("The settlement must expose a savings entry point.");
    await scene();
    await page.goto("/");
    await verify(page.locator(".fl-balance"),"after repayment available","₹5,399.99");
    await verify(amount(page,"Your share","Still owed to you"),"after repayment owed","₹300.00");
    await verify(amount(page,"Your share","Your personal share"),"after repayment personal","₹300.01");
    await page.goto(receiptURL);
    await verify(page.getByRole("article",{name:"Original payment receipt"}).locator(".fl-detail-amount"),"after repayment original","₹900.01");
    await page.goto(saveURL);
    const trip=page.getByRole("link",{name:/Trip fund/});
    const goalURL=await trip.getAttribute("href");
    if (!goalURL) throw new Error("The Trip fund must have a direct detail route.");
    await trip.click();
    await expect(page).toHaveURL(/\/goals\/detail\//);
    await page.getByRole("button",{name:"Add money"}).click();
    await expect(page.getByLabel("Amount in rupees")).toHaveValue("300.00");
    await page.getByLabel("Amount in rupees").fill("200.00");
    await page.getByRole("button",{name:"Review contribution"}).click();
    await scene();
    await page.getByRole("button",{name:"Confirm contribution"}).click();
    await expect(page.getByRole("region",{name:"Goal progress"})).toContainText("24% funded");
    await scene();
    await page.goto("/");
    await verify(page.locator(".fl-balance"),"after savings available","₹5,199.99");
    await verify(page.locator(".fl-balance-breakdown dd").nth(0),"after savings reserved","₹1,200.00");
    await verify(page.locator(".fl-balance-breakdown dd").nth(1),"after savings total","₹6,399.99");
    await verify(amount(page,"Your share","Still owed to you"),"after savings owed","₹300.00");
    await verify(amount(page,"Your share","Your personal share"),"after savings personal","₹300.01");
    await scene();
    await page.reload();
    await verify(page.locator(".fl-balance"),"refresh available","₹5,199.99");
    await verify(page.locator(".fl-balance-breakdown dd").nth(0),"refresh reserved","₹1,200.00");
    await verify(amount(page,"Your share","Still owed to you"),"refresh owed","₹300.00");
    await page.goto("/install/");
    await expect(page.getByRole("status")).toContainText("Available offline",{timeout:30000});
    await browser.close();
    if (videoPath) await copyFile(videoPath,info.outputPath("signature.webm"));
    browser=await chromium.launchPersistentContext(path,{...emulate,offline:true});
    page=await browser.newPage();
    const restartVideoPath=await page.video()?.path();
    await page.goto("/");
    await verify(page.locator(".fl-balance"),"offline restart available","₹5,199.99");
    await verify(page.locator(".fl-balance-breakdown dd").nth(0),"offline restart reserved","₹1,200.00");
    await verify(page.locator(".fl-balance-breakdown dd").nth(1),"offline restart total","₹6,399.99");
    await verify(amount(page,"Your share","Still owed to you"),"offline restart owed","₹300.00");
    await verify(amount(page,"Your share","Your personal share"),"offline restart personal","₹300.01");
    await scene();
    await page.goto("/activity/");
    await expect(page.getByRole("link",{name:/Lake Café/})).toContainText("₹900.01");
    await expect(page.getByRole("link",{name:/Dev.*Reimbursement/})).toContainText("₹300.00");
    await expect(page.getByRole("link",{name:/Moved to savings/}).first()).toContainText("₹200.00");
    await scene();
    await page.goto(spaceURL);
    await expect(page.getByRole("article",{name:"Lake Café"})).toContainText("Partially settled");
    await scene();
    await page.goto("/insights/");
    const comparison=page.getByRole("region",{name:"Spending comparison"});
    await expect(comparison).toContainText("₹900.01");
    await expect(comparison).toContainText("₹300.01");
    await expect(comparison).toContainText("₹300.00");
    await scene();
    await page.goto(goalURL);
    await expect(page.getByRole("region",{name:"Goal progress"})).toContainText("24% funded");
    await expect(page.getByRole("complementary",{name:"Wallet breakdown"})).toContainText("₹6,399.99");
    await scene();
    await page.goto(receiptURL);
    await verify(page.getByRole("article",{name:"Original payment receipt"}).locator(".fl-detail-amount"),"offline restart receipt","₹900.01");
    const download=page.waitForEvent("download");
    await page.getByRole("button",{name:"Download PDF receipt"}).click();
    await (await download).saveAs(info.outputPath("signature-receipt.pdf"));
    await scene();
    await browser.close();
    if (restartVideoPath) await copyFile(restartVideoPath,info.outputPath("signature-offline.webm"));
    await writeFile(info.outputPath("signature-values.json"),JSON.stringify(observed,null,2)+"\n");
  } finally {
    await browser.close();
    await rm(path,{recursive:true,force:true,maxRetries:2,retryDelay:100});
  }
});
