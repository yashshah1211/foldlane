import { expect, test } from "@playwright/test";

test("onboarding validates names, restores the draft and keeps completion", async ({page}) => {
  await page.goto("/onboarding/");
  await page.getByRole("button",{name:"Start setup"}).click();
  await page.getByRole("button",{name:"Continue to wallet"}).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Choose Mira or Kavya");
  await page.getByRole("radio",{name:"Kavya"}).check();
  await page.getByRole("button",{name:"Continue to wallet"}).click();
  await page.getByRole("radio",{name:/Practice wallet/}).check();
  await page.getByRole("radio",{name:"Shared expenses"}).check();
  await page.reload();
  await expect(page.getByRole("radio",{name:/Practice wallet/})).toBeChecked();
  await page.getByRole("button",{name:"Back",exact:true}).click();
  await expect(page.getByRole("radio",{name:"Kavya"})).toBeChecked();
  await page.getByRole("button",{name:"Continue to wallet"}).click();
  await page.getByRole("button",{name:"Open my wallet"}).click();
  await expect(page.getByRole("heading",{name:"Hello, Kavya."})).toBeVisible();
  await expect(page.locator(".fl-balance")).toHaveText("₹500.00");
  await page.goto("/onboarding/");
  await expect(page.getByRole("heading",{name:"Your wallet is ready."})).toBeVisible();
});

test("shared lunch reconciles receipt, share, reimbursements and savings after refresh",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Explore a shared lunch"}).click();
  await page.getByRole("button",{name:"Keep wallet"}).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹6,000.00");
  await page.getByRole("button",{name:"Explore a shared lunch"}).click();
  await page.getByRole("button",{name:"Load shared lunch"}).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹5,199.99");
  await page.reload();
  const share=page.getByRole("region",{name:"Your share"});
  for (const amount of ["₹900.01","₹300.01","₹600.00","₹200.00"]) await expect(share.getByText(amount,{exact:true})).toBeVisible();
  await expect(share.getByText("₹300.00",{exact:true})).toHaveCount(2);
  await expect(page.getByText("₹1,200.00",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"See original receipt"}).click();
  await expect(page.getByRole("article",{name:"Original payment receipt"}).getByText("₹900.01",{exact:true})).toBeVisible();
  await expect(page.getByRole("region",{name:"How it was shared"}).getByText("₹300.01",{exact:true})).toBeVisible();
  await page.goBack();
  await page.getByRole("button",{name:"Hide balances"}).click();
  await page.reload();
  await expect(page.locator(".fl-balance")).toHaveText("•••••");
  await page.getByRole("button",{name:"Show balances"}).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹5,199.99");
});

test("contacts, insufficient funds, duplicate confirmation and note on original receipt",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Send money"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("searchbox",{name:"Find a demo contact"}).fill("Noor");
  await expect(dialog.getByLabel("Demo contact",{exact:true})).toHaveValue("03");
  await dialog.getByLabel("Amount in rupees").fill("6000.01");
  await dialog.getByRole("button",{name:"Review payment"}).click();
  await expect(dialog.getByRole("alert")).toContainText("₹6,000.00 available");
  await dialog.getByLabel("Amount in rupees").fill("80.25");
  await dialog.getByLabel("Payment note (optional)").fill("Weekend lunch");
  await dialog.getByRole("button",{name:"Review payment"}).click();
  const confirm=dialog.getByRole("button",{name:"Confirm simulated payment"});
  await confirm.evaluate(button=>{(button as HTMLButtonElement).click();(button as HTMLButtonElement).click();});
  await expect(dialog.getByRole("heading",{name:"Payment complete"})).toBeVisible();
  await expect(dialog.getByText("₹5,919.75",{exact:true})).toBeVisible();
  await expect(dialog.getByRole("button",{name:"Download PDF receipt"})).toBeVisible();
  await dialog.getByRole("link",{name:"View receipt"}).click();
  await expect(page.getByText("Weekend lunch",{exact:true})).toBeVisible();
  await page.goto("/activity/");
  await page.getByLabel("Direction").selectOption("outgoing");
  await expect(page.getByRole("region",{name:"Transaction records"}).getByRole("link")).toHaveCount(1);
});

test("receiving identity is local, scannable as a demo asset and never accepted as a merchant QR",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Receive money"}).click();
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("textbox",{name:"Your demo ID"})).toHaveValue("mira@foldlane-demo");
  const qr=dialog.getByRole("img",{name:"Mira’s simulated receiving QR"});
  await expect.poll(()=>qr.evaluate(node=>(node as HTMLImageElement).naturalWidth)).toBe(320);
  await page.goto("/scan/");
  await page.getByLabel("Upload a QR image").setInputFiles("public/brand/receive-mira.png");
  await expect(page.getByRole("status")).toContainText("outside the Foldlane demo");
  await expect(page.getByRole("link",{name:"Review demo payment"})).toHaveCount(0);
});

test("scanner decodes a simulated camera stream and stops its track",async({page})=>{
  await page.addInitScript(()=>{
    const media = navigator.mediaDevices;
    Object.defineProperty(media,"getUserMedia",{value:async()=>{
      const frame = document.createElement("canvas");
      frame.width=320;
      frame.height=320;
      const image = new Image();
      image.src="/brand/lake-cafe-qr.png";
      await image.decode();
      const drawing=frame.getContext("2d")!;
      drawing.imageSmoothingEnabled=false;
      const feed=frame.captureStream(10);
      const track=feed.getVideoTracks()[0]!;
      const interval=window.setInterval(()=>drawing.drawImage(image,0,0,320,320),50);
      const stop=track.stop.bind(track);
      track.stop=()=>{window.clearInterval(interval);stop();document.body.dataset.demoCameraStopped="true";};
      return feed;
    }});
  });
  await page.goto("/scan/");
  await page.getByRole("button",{name:"Use camera"}).click();
  await expect(page.getByRole("status")).toContainText("Verified demo recipient");
  await expect(page.locator("body")).toHaveAttribute("data-demo-camera-stopped","true");
});
