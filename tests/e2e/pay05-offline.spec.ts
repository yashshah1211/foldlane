import { chromium, expect, test } from "@playwright/test";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("the offline application commits a due payment, split, cashback and read state across restarts",async({},info)=>{
  test.setTimeout(150_000);
  const profile = await mkdtemp(join(tmpdir(),"foldlane-pay05-"));
  const recording = process.env.FOLDLANE_RECORD === "1";
  const settings = {baseURL:"http://127.0.0.1:4317",viewport:{width:1024,height:900}};
  let context = await chromium.launchPersistentContext(profile,settings);
  const seen: Record<string,{expected:string;observed:string}> = {};
  try {
    let page = await context.newPage();
    await page.goto("/install/");
    await expect(page.getByRole("status")).toContainText("Available offline",{timeout:40_000});
    await page.goto("/");
    await page.getByRole("button",{name:"Appearance",exact:true}).click();
    await page.getByRole("radio",{name:"Dark",exact:true}).check();
    await page.getByRole("button",{name:"Done"}).click();
    await context.close();

    context = await chromium.launchPersistentContext(profile,{...settings,offline:true,
      ...(recording ? {recordVideo:{dir:info.outputPath("video"),size:settings.viewport}} : {})});
    page = await context.newPage();
    const video = await page.video()?.path();
    const scene = async()=>{ if (recording) await new Promise(resolve=>setTimeout(resolve,1300)); };
    const dialog = ()=>page.getByRole("dialog");
    const wallet = async (key:string,expected:string)=>{
      await page.goto("/");
      const amount = page.locator(".fl-balance");
      await expect(amount).toHaveText(expected);
      seen[key]={expected,observed:(await amount.textContent())?.trim() ?? ""};
    };
    await wallet("offline opening available","₹6,000.00");
    await expect(page.locator(".fl-shell")).toHaveAttribute("data-theme","dark");
    await page.goto("/recurring/");
    await page.getByRole("button",{name:"Schedule a payment"}).click();
    await dialog().getByLabel("Recipient").selectOption("corner-books");
    await dialog().getByLabel("Amount in rupees").fill("120.01");
    await dialog().getByLabel("Frequency").selectOption("weekly");
    await dialog().getByLabel("First due date").fill("2026-12-06");
    await scene();
    await dialog().getByRole("button",{name:"Create schedule"}).click();
    await expect(page).toHaveURL(/\/recurring\/detail\//);
    const scheduleURL = page.url();
    await page.getByRole("button",{name:"Advance demo date"}).click();
    await dialog().getByLabel("Days to advance").selectOption("1");
    await dialog().getByRole("button",{name:"Confirm date advance"}).click();
    await page.goto("/notifications/");
    const reminder = page.getByRole("article",{name:"Recurring payment due"});
    await expect(reminder).toContainText("₹120.01");
    await scene();
    await reminder.getByRole("link",{name:"View details: Recurring payment due"}).click();
    await page.getByRole("region",{name:"Ready for review"}).getByRole("button",{name:"Review payment"}).click();
    await scene();
    await dialog().getByRole("button",{name:"Confirm simulated payment"}).click();
    const recurringReceipt = await page.getByRole("link",{name:"View payment receipt"}).first().getAttribute("href");
    if (!recurringReceipt) throw new Error("The authorized occurrence must produce a receipt.");
    await scene();
    await wallet("offline after recurring","₹5,879.99");

    await page.getByRole("button",{name:"Send money"}).click();
    await dialog().getByLabel("Payment method").selectOption("merchant");
    await dialog().getByLabel("Amount in rupees").fill("900.01");
    await dialog().getByRole("button",{name:"Review payment"}).click();
    await expect(dialog()).toContainText("can earn ₹9.00");
    await dialog().getByRole("button",{name:"Confirm simulated payment"}).click();
    const caféReceipt = await dialog().getByRole("link",{name:"View receipt"}).getAttribute("href");
    if (!caféReceipt) throw new Error("The café payment must produce a receipt.");
    await dialog().getByRole("link",{name:"Split this payment"}).click();
    await dialog().getByRole("button",{name:"Review allocation"}).click();
    await expect(dialog()).toContainText("₹300.01");
    await dialog().getByRole("button",{name:"Confirm allocation"}).click();
    await expect(page.getByRole("article",{name:"Lake Café"})).toContainText("₹600.00");
    const spaceURL = page.url();
    await page.goto("/rewards/");
    await page.getByRole("button",{name:"Claim ₹9.00"}).click();
    await scene();
    await dialog().getByRole("button",{name:"Confirm cashback claim"}).click();
    await expect(page.getByRole("status")).toContainText("₹9.00 cashback is in your wallet.");
    await scene();
    await wallet("offline after cashback","₹4,988.98");
    await page.goto("/notifications/");
    await expect(page.getByRole("article",{name:"Cashback received"})).toBeVisible();
    await page.getByRole("button",{name:"Mark all as read"}).click();
    await expect(page.getByRole("link",{name:"Notifications",exact:true})).toHaveAttribute("aria-current","page");
    await scene();
    await context.close();
    if (video) await copyFile(video,info.outputPath("pay05-offline.webm"));

    context = await chromium.launchPersistentContext(profile,{...settings,offline:true});
    page = await context.newPage();
    await wallet("offline restart available","₹4,988.98");
    await expect(page.locator(".fl-shell")).toHaveAttribute("data-theme","dark");
    await page.getByRole("link",{name:"Notifications",exact:true}).click();
    await page.getByRole("button",{name:"Unread",exact:true}).click();
    await expect(page.getByText("You’re caught up")).toBeVisible();
    await page.goto(scheduleURL);
    await expect(page.getByRole("region",{name:"Execution history"})).toContainText("₹120.01");
    await page.goto("/activity/");
    await expect(page.getByRole("region",{name:"Transaction records"})).toContainText("Cashback");
    await page.goto("/insights/");
    const comparison = page.getByRole("region",{name:"Spending comparison"});
    await expect(comparison).toContainText("₹1,020.02");
    await expect(comparison).toContainText("₹420.02");
    await page.goto(spaceURL);
    await expect(page.getByRole("article",{name:"Lake Café"})).toContainText("₹600.00");
    await page.goto("/goals/detail/?id=trip-fund");
    await expect(page.getByRole("region",{name:"Goal progress"})).toContainText("₹1,000.00");
    await page.goto("/rewards/");
    await expect(page.getByRole("region",{name:"Cashback overview"})).toContainText("₹9.00");
    await page.goto(caféReceipt);
    await expect(page.getByRole("article",{name:"Original payment receipt"})).toContainText("₹900.01");
    await page.goto(recurringReceipt);
    await expect(page.getByRole("article",{name:"Original payment receipt"})).toContainText("₹120.01");
    const download = page.waitForEvent("download");
    await page.getByRole("button",{name:"Download PDF receipt"}).click();
    await (await download).saveAs(info.outputPath("recurring-offline.pdf"));
    await writeFile(info.outputPath("offline-values.json"),JSON.stringify(seen,null,2)+"\n");
  } finally {
    await context.close();
    await rm(profile,{recursive:true,force:true,maxRetries:2,retryDelay:100});
  }
});

test("retrying interrupted wallet initialization preserves committed records",async({page,context})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Send money"}).click();
  await page.getByLabel("Amount in rupees").fill("52.05");
  await page.getByRole("button",{name:"Review payment"}).click();
  await page.getByRole("button",{name:"Confirm simulated payment"}).click();
  const receipt = await page.getByRole("link",{name:"View receipt"}).getAttribute("href");
  if (!receipt) throw new Error("The committed payment must have a receipt.");
  const reopen = await context.newPage();
  await reopen.addInitScript(()=>{
    Object.defineProperty(indexedDB,"open",{configurable:true,value:()=>{
      throw new DOMException("Local storage was interrupted.","InvalidStateError");
    }});
  });
  await reopen.goto("/");
  await expect(reopen.getByRole("main").getByRole("alert")).toContainText("Local storage was interrupted.");
  await expect(reopen.locator(".fl-balance")).toHaveCount(0);
  await reopen.evaluate(()=>Reflect.deleteProperty(indexedDB,"open"));
  await reopen.getByRole("button",{name:"Retry local storage"}).click();
  await expect(reopen.locator(".fl-balance")).toHaveText("₹5,947.95");
  await page.goto(receipt);
  await expect(page.getByRole("article",{name:"Original payment receipt"})).toContainText("₹52.05");
});
