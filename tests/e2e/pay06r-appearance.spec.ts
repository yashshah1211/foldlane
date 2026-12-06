import { chromium, expect, test, type Page } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const light = "rgb(247, 246, 237)";
const dark = "rgb(23, 40, 32)";

for (const [choice, device, color] of [["dark","light",dark],["light","dark",light]] as const) {
  test("explicit "+choice+" applies before hydration on an opposing device",async({page})=>{
    await page.setViewportSize({width:390,height:850});
    await page.emulateMedia({colorScheme:device});
    await page.addInitScript(value=>localStorage.setItem("foldlane:appearance",value),choice);
    let release!:()=>void;
    const barrier = new Promise<void>(resolve=>{release=resolve;});
    await page.route("**/_next/static/**/*.js",async route=>{await barrier; await route.continue();});
    try {
      for (const [path,shell] of [["/",".fl-shell"],["/activity/",".fl-shell"],["/insights/",".fl-shell"],["/onboarding/",".pl-onboarding"],["/scan/",".fl-utility"],["/install/",".fl-utility"]] as const) {
        await page.goto(path,{waitUntil:"commit"});
        await expect(page.locator("html")).toHaveAttribute("data-foldlane-theme",choice);
        await expect(page.locator(shell)).toHaveCSS("background-color",color);
        await expect(page.locator("html")).toHaveCSS("background-color",color);
        if (choice==="dark" && path==="/insights/") {
          await expect(page.locator(".fl-shell")).toHaveAttribute("data-theme","system");
          await page.screenshot({path:test.info().outputPath("theme-first-frame.png"),timeout:10000});
        }
      }
    } finally { release(); }
    await page.unrouteAll({behavior:"wait"});
    await page.reload();
    await expect(page.locator(".fl-utility")).toHaveAttribute("data-theme",choice);
    await expect(page.locator(".fl-utility")).toHaveCSS("background-color",color);
  });
}

test("explicit appearance follows an offline browser restart and System follows media",async({},info)=>{
  test.setTimeout(75_000);
  const dir=await mkdtemp(join(tmpdir(),"foldlane-theme-"));
  const settings={baseURL:"http://127.0.0.1:4317",viewport:{width:1024,height:850},colorScheme:"light" as const};
  let context=await chromium.launchPersistentContext(dir,settings);
  try {
    let page=await context.newPage();
    await page.goto("/");
    await chooseTheme(page,"Dark");
    await page.goto("/install/");
    await expect(page.getByRole("status")).toContainText("Available offline",{timeout:40_000});
    await context.close();
    context=await chromium.launchPersistentContext(dir,{...settings,offline:true});
    page=await context.newPage();
    await page.goto("/insights/",{waitUntil:"commit"});
    await expect(page.locator("html")).toHaveCSS("background-color",dark);
    await expect(page.getByRole("region",{name:"Spending comparison"})).toBeVisible();
    await page.screenshot({path:info.outputPath("theme-offline.png")});
    await chooseTheme(page,"Use device setting");
    await expect(page.locator("html")).toHaveCSS("background-color",light);
    await page.emulateMedia({colorScheme:"dark"});
    await expect(page.locator("html")).toHaveCSS("background-color",dark);
  } finally {
    await context.close();
    await rm(dir,{recursive:true,force:true,maxRetries:2,retryDelay:100});
  }
});

async function chooseTheme(page: Page, name: string) {
  await page.getByRole("button",{name:"Appearance",exact:true}).click();
  await page.getByRole("radio",{name,exact:true}).check();
  await page.getByRole("button",{name:"Done",exact:true}).click();
}

test("keyboard focus stays above the fixed mobile navigation at 320 pixels",async({page},info)=>{
  await page.setViewportSize({width:320,height:640});
  for (const path of ["/","/activity/","/insights/","/spaces/","/goals/","/recurring/","/rewards/","/notifications/"]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("heading",{level:1})).toBeVisible();
    await expect(page.getByText("Opening your local wallet…")).toHaveCount(0);
    let reachedBasis = false;
    for (let step=0;step<38;step++) {
      await page.keyboard.press(step < 30 ? "Tab" : "Shift+Tab");
      const result=await page.evaluate(async()=>{
        await new Promise(requestAnimationFrame);
        const target=document.activeElement;
        const nav=document.querySelector(".fl-mobile-nav");
        if (!target?.closest("main") || !nav || target.getAttribute("tabindex")==="-1") return null;
        const box=target.getBoundingClientRect();
        const bar=nav.getBoundingClientRect();
        const hit=document.elementFromPoint(box.left+box.width/2,Math.min(box.bottom-2,bar.top-2));
        return {name:target.textContent?.trim(), visible:box.top<bar.top && box.bottom>0 && !nav.contains(hit),
          bottom:box.bottom,navTop:bar.top,outline:getComputedStyle(target).outlineStyle};
      });
      if (!result) continue;
      expect(result.visible,JSON.stringify({path,result})).toBe(true);
      if (path==="/insights/" && result.name==="Personal spending" && !reachedBasis) {
        expect(result.bottom).toBeLessThanOrEqual(result.navTop);
        expect(result.outline).not.toBe("none");
        reachedBasis=true;
        await page.screenshot({path:info.outputPath("keyboard-insights.png")});
      }
    }
    if (path==="/insights/") expect(reachedBasis).toBe(true);
  }
});
