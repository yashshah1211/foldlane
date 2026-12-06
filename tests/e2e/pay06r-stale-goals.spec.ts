import { expect, test, type Page } from "@playwright/test";

const goal = "/goals/detail/?id=trip-fund";

async function openReview(page: Page, operation: "contribution" | "withdrawal" | "funded closure") {
  const dialog = page.getByRole("dialog");
  if (operation === "funded closure") {
    await page.getByRole("button",{name:"Close goal",exact:true}).click();
    await dialog.getByRole("checkbox",{name:/Return ₹1,000.00/}).check();
    return dialog.getByRole("button",{name:"Return funds and close"});
  }
  await page.getByRole("button",{name:operation === "contribution" ? "Add money" : "Withdraw money",exact:true}).click();
  await dialog.getByLabel("Amount in rupees").fill("123.45");
  await dialog.getByRole("button",{name:"Review "+operation,exact:true}).click();
  return dialog.getByRole("button",{name:"Confirm "+operation,exact:true});
}

async function reset(page: Page) {
  await page.locator(".fl-profile").click();
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("button",{name:"Reset demo",exact:true}).click();
  await dialog.getByRole("button",{name:"Reset demo",exact:true}).click();
}

async function freshBalances(page: Page) {
  await expect(page.locator(".fl-balance")).toHaveText("₹6,000.00");
  await expect(page.locator(".fl-balance-breakdown dd")).toHaveText(["₹1,000.00","₹7,000.00"]);
  await expect(page.locator(".fl-update-button")).toHaveAttribute("aria-label","Notifications");
}

for (const action of ["Send money","Receive money"] as const) {
  test(action+" review stays bound to the replaced wallet after reload",async({page,context})=>{
    await page.goto("/");
    await page.getByRole("button",{name:action,exact:true}).click();
    await page.getByLabel("Amount in rupees").fill("123.45");
    await page.getByRole("button",{name:"Review payment",exact:true}).click();
    await expect(page.getByRole("button",{name:"Confirm simulated payment",exact:true})).toBeVisible();
    const other=await context.newPage();
    await other.goto("/");
    await reset(other);
    await freshBalances(other);
    await page.reload();
    const dialog=page.getByRole("dialog",{name:"Payment review expired"});
    await expect(dialog.getByRole("alert")).toContainText("wallet was reset or replaced");
    await dialog.getByRole("button",{name:"Close expired review"}).click();
    await freshBalances(page);
  });
}

test("a stale cashback confirmation cannot claim the replacement example's matching award",async({page,context})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Send money",exact:true}).click();
  await page.getByLabel("Payment method").selectOption("merchant");
  await page.getByLabel("Amount in rupees").fill("900.01");
  await page.getByRole("button",{name:"Review payment"}).click();
  await page.getByRole("button",{name:"Confirm simulated payment"}).click();
  await page.getByRole("link",{name:"View ₹9.00 cashback"}).click();
  await page.getByRole("button",{name:"Claim ₹9.00"}).click();
  await expect(page.getByRole("dialog",{name:"Claim cashback"})).toBeVisible();
  const other=await context.newPage();
  await other.goto("/");
  await other.getByRole("button",{name:"Explore a shared lunch"}).click();
  await other.getByRole("button",{name:"Load shared lunch"}).click();
  await expect(other.locator(".fl-balance")).toHaveText("₹5,199.99");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/wallet was replaced in another tab/)).toBeVisible();
  await expect(page.getByRole("button",{name:"Claim ₹9.00"})).toBeVisible();
  await other.reload();
  await expect(other.locator(".fl-balance")).toHaveText("₹5,199.99");
});

for (const operation of ["contribution","withdrawal","funded closure"] as const) {
  for (const sync of ["after refresh","without refresh"] as const) {
    test(operation+" rejects a stale review "+sync,async({page,context},info)=>{
      await page.goto("/");
      await page.getByRole("button",{name:"Send money",exact:true}).click();
      await page.getByLabel("Amount in rupees").fill("1");
      await page.getByRole("button",{name:"Review payment",exact:true}).click();
      await page.getByRole("button",{name:"Confirm simulated payment",exact:true}).click();
      await expect(page.getByRole("link",{name:"View receipt"})).toBeVisible();
      await page.getByRole("button",{name:"Return home"}).click();
      const oldTab=await context.newPage();
      if (sync === "without refresh") {
        await oldTab.addInitScript(()=>{
          Object.defineProperty(window,"BroadcastChannel",{value:undefined});
          const addWindow=window.addEventListener.bind(window);
          const addDocument=document.addEventListener.bind(document);
          Object.defineProperty(window,"addEventListener",{value:(...args:Parameters<EventTarget["addEventListener"]>)=>{
            const [type,handler,options]=args;
            if (handler && type!=="focus" && type!=="pageshow") addWindow(type,handler,options);
          }});
          Object.defineProperty(document,"addEventListener",{value:(...args:Parameters<EventTarget["addEventListener"]>)=>{
            const [type,handler,options]=args;
            if (handler && type!=="visibilitychange") addDocument(type,handler,options);
          }});
        });
      }
      await oldTab.goto(goal);
      await expect(oldTab.locator(".fl-update-button")).toHaveAttribute("aria-label","Notifications, 1 unread");
      const confirm=await openReview(oldTab,operation);
      await reset(page);
      await freshBalances(page);
      await expect(oldTab.locator(".fl-update-button")).toHaveAttribute("aria-label",sync === "after refresh" ? "Notifications" : "Notifications, 1 unread");
      await confirm.click();
      await expect(oldTab.getByRole("dialog").getByRole("alert")).toContainText("wallet was reset or replaced");
      await page.reload();
      await freshBalances(page);
      await info.attach("post-reset",{body:JSON.stringify({operation,sync,available:await page.locator(".fl-balance").textContent(),
        allocated:await page.locator(".fl-balance-breakdown dd").first().textContent(),rejected:true}),contentType:"application/json"});
      await page.goto(goal);
      const progress=page.getByRole("region",{name:"Goal progress"});
      await expect(progress).toContainText("₹1,000.00");
      await expect(progress).not.toContainText("Closed");
      await expect(page.getByRole("region",{name:"Savings history"}).getByRole("link")).toHaveCount(1);
      const fresh=await openReview(page,"contribution");
      await fresh.click();
      await expect(progress).toContainText("₹1,123.45");
    });
  }
}
