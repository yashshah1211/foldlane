import {expect, test, type Page} from "@playwright/test";

function payment(page: Page) { return page.getByRole("dialog"); }
function available(page: Page) { return page.locator(".fl-balance"); }
function activity(page: Page) { return page.getByRole("region",{name:"Transaction records"}); }

async function reviewContact(page: Page, amount: string, contact = "Dev") {
  await page.getByRole("button",{name:"Send money"}).click();
  await payment(page).getByLabel("Payment method").selectOption("contact");
  await payment(page).getByLabel("Demo contact",{exact:true}).selectOption({label:contact});
  await payment(page).getByLabel("Amount in rupees").fill(amount);
  await payment(page).getByRole("button",{name:"Review payment"}).click();
  await expect(payment(page).getByRole("heading",{name:"Review payment"})).toBeVisible();
}

async function confirm(page: Page) {
  await payment(page).getByRole("button",{name:"Confirm simulated payment"}).click();
  await expect(payment(page).getByRole("heading",{name:"Payment complete"})).toBeVisible();
}

test("demo onboarding and preference persist, and reset restores the deterministic wallet",async({page})=>{
  await page.goto("/");
  await page.getByRole("link",{name:"Set up demo profile",exact:true}).click();
  await page.getByRole("button",{name:"Start setup"}).click();
  await page.getByRole("radio",{name:"Kavya"}).check();
  await page.getByRole("button",{name:"Continue to wallet"}).click();
  await page.getByRole("radio",{name:/Practice wallet/}).check();
  await page.getByRole("radio",{name:"Savings goals"}).check();
  await page.getByRole("button",{name:"Open my wallet"}).click();
  const dialog=page.getByRole("dialog");
  await expect(available(page)).toHaveText("₹500.00");
  await page.reload();
  await expect(page.getByText("Hello, Kavya.")).toBeVisible();
  await expect(available(page)).toHaveText("₹500.00");
  await expect(page.getByRole("link",{name:"Set up demo profile",exact:true})).toHaveCount(0);
  await page.locator(".fl-profile").click();
  await dialog.getByRole("button",{name:/Demo profile/}).click();
  await expect(dialog.getByLabel("Wallet priority")).toHaveValue("saving");
  await dialog.getByLabel("Wallet priority").selectOption("shared");
  await dialog.getByRole("button",{name:"Save preferences"}).click();
  await expect(dialog).toHaveCount(0);
  await page.locator(".fl-profile").click();
  await expect(dialog.getByText("Shared expenses",{exact:true})).toBeVisible();
  await dialog.getByRole("button",{name:"Reset demo"}).click();
  await dialog.getByRole("button",{name:"Reset demo"}).click();
  await expect(dialog).toHaveCount(0);
  await expect(available(page)).toHaveText("₹6,000.00");
  await expect(page.getByRole("link",{name:"Set up demo profile",exact:true})).toBeVisible();
});

test("contact and demo UPI payments share the same review and searchable committed records",async({page})=>{
  await page.goto("/");
  await reviewContact(page,"38.75");
  await confirm(page);
  await payment(page).getByRole("button",{name:"Close dialog"}).click();
  await page.getByRole("button",{name:"Send money"}).click();
  const dialog=payment(page);
  await dialog.getByLabel("Payment method").selectOption("upi");
  await dialog.getByLabel("Demo UPI ID").fill("nobody@outside-demo");
  await dialog.getByLabel("Amount in rupees").fill("0.01");
  await dialog.getByRole("button",{name:"Review payment"}).click();
  await expect(dialog.getByRole("alert")).toContainText("demo UPI ID");
  await dialog.getByLabel("Demo UPI ID").fill(" DEV@FOLDLANE-DEMO ");
  await dialog.getByRole("button",{name:"Review payment"}).click();
  await expect(dialog.getByText("Dev",{exact:true})).toBeVisible();
  await page.reload();
  await confirm(page);
  await dialog.getByRole("link",{name:"View receipt"}).click();
  await expect(page.getByText("Demo UPI ID",{exact:true})).toBeVisible();
  await expect(page.getByText("₹0.01",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Download PDF receipt"})).toBeVisible();
  await page.getByRole("link",{name:"Back to activity"}).click();
  await page.getByLabel("Search transactions").fill("DEV@FOLDLANE-DEMO");
  await page.getByLabel("Direction").selectOption("outgoing");
  await page.getByLabel("Sort transactions").selectOption("largest");
  await expect(activity(page).getByRole("link")).toHaveCount(2);
  await expect(activity(page).getByRole("link").first()).toContainText("₹38.75");
  await page.getByLabel("From date").fill("2026-12-06");
  await expect(page.getByText("No matching transactions.")).toBeVisible();
  await page.getByLabel("From date").fill("2026-12-05");
  await expect(activity(page).getByRole("link")).toHaveCount(2);
  await page.goto("/");
  await expect(available(page)).toHaveText("₹5,961.24");
  await expect(page.getByRole("region",{name:"Wallet updates"}).getByRole("link",{name:"Payment sent"})).toHaveCount(2);
});

test("receiving a transfer and settling a request update available funds exactly once",async({page,context})=>{
  // Both request sheets must submit against the same pending request.
  await context.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { value: undefined });
    for (const [target, events] of [[window, ["focus", "pageshow"]], [document, ["visibilitychange"]]] as const) {
      const subscribe = target.addEventListener.bind(target) as EventTarget["addEventListener"];
      target.addEventListener = (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
        if (!(events as readonly string[]).includes(type)) subscribe(type, listener, options);
      };
    }
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Receive money"}).click();
  await payment(page).getByLabel("Demo sender").selectOption({label:"Noor"});
  await payment(page).getByLabel("Amount in rupees").fill("100.05");
  await payment(page).getByRole("button",{name:"Review payment"}).click();
  await expect(payment(page).getByRole("heading",{name:"Review payment"})).toBeVisible();
  await confirm(page);
  await expect(payment(page).getByRole("status")).toContainText("₹100.05 received");
  await payment(page).getByRole("button",{name:"Close dialog"}).click();
  await expect(available(page)).toHaveText("₹6,100.05");
  await page.getByRole("button",{name:"Request money"}).click();
  await payment(page).getByLabel("Request from").selectOption({label:"Dev"});
  await payment(page).getByLabel("Request amount in rupees").fill("72.92");
  await payment(page).getByRole("button",{name:"Save request"}).click();
  await expect(payment(page).getByRole("article",{name:"Dev request for ₹72.92"})).toContainText("Pending");
  await expect(available(page)).toHaveText("₹6,100.05");
  const second=await context.newPage();
  await second.goto("/");
  await second.getByRole("button",{name:"Request money"}).click();
  await expect(payment(second).getByRole("article",{name:"Dev request for ₹72.92"})).toContainText("Pending");
  const settle = [page,second].map(tab=>payment(tab).getByRole("button",{name:"Simulate request payment"}));
  // Both tabs must finish entering their sheets before the competing clicks.
  await Promise.all(settle.map(button=>button.click({trial:true})));
  await Promise.all(settle.map(button=>button.click()));
  for (const tab of [page,second]) {
    await expect(payment(tab).getByRole("status")).toHaveText("Simulated request payment saved.");
    await expect(payment(tab).getByRole("article",{name:"Dev request for ₹72.92"})).toContainText("Paid");
    await expect(payment(tab).getByRole("link",{name:"View request payment"})).toBeVisible();
  }
  expect(await payment(page).getByRole("link",{name:"View request payment"}).getAttribute("href")).toBe(
    await payment(second).getByRole("link",{name:"View request payment"}).getAttribute("href"));
  await page.goto("/");
  await expect(available(page)).toHaveText("₹6,172.97");
  await page.goto("/activity/");
  await page.getByLabel("Direction").selectOption("incoming");
  await expect(activity(page).getByRole("link")).toHaveCount(2);
});

test("cancelled attempts and requests remain visible without posting money",async({page})=>{
  await page.goto("/");
  await reviewContact(page,"1.50","Noor");
  await payment(page).getByRole("button",{name:"Cancel payment"}).click();
  await expect(payment(page)).toHaveCount(0);
  await page.getByRole("button",{name:"Request money"}).click();
  await payment(page).getByLabel("Request amount in rupees").fill("2.95");
  await payment(page).getByRole("button",{name:"Save request"}).click();
  await payment(page).getByRole("button",{name:"Cancel request"}).click();
  await expect(payment(page).getByRole("article",{name:"Dev request for ₹2.95"})).toContainText("Cancelled");
  await payment(page).getByRole("button",{name:"Close dialog"}).click();
  await expect(available(page)).toHaveText("₹6,000.00");
  await page.goto("/activity/");
  await page.getByLabel("Status").selectOption("cancelled");
  await activity(page).getByRole("link",{name:/Noor/}).click();
  await expect(page.getByText("Cancelled",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Download PDF receipt"})).toHaveCount(0);
});

test("uploaded demo QR preserves the verified payment method through detail",async({page})=>{
  await page.goto("/scan/");
  await page.getByLabel("Upload a QR image").setInputFiles("public/brand/lake-cafe-qr.png");
  await page.getByRole("link",{name:"Review demo payment"}).click();
  await expect(payment(page).getByText("Verified demo QR")).toBeVisible();
  await payment(page).getByLabel("Amount in rupees").fill("12.34");
  await payment(page).getByRole("button",{name:"Review payment"}).click();
  await confirm(page);
  await payment(page).getByRole("link",{name:"View receipt"}).click();
  await expect(page.getByText("Demo QR",{exact:true})).toBeVisible();
  await expect(page.getByText("₹12.34",{exact:true})).toBeVisible();
});
