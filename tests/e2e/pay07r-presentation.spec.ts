import { mkdir } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";

const widths = [320, 390, 430, 670, 671, 760, 761, 768, 800, 801, 960, 1024, 1074, 1075,
  1152, 1153, 1163, 1164, 1190, 1191, 1193, 1205, 1206, 1440, 1920];
const capture = process.env.FOLDLANE_PRESENTATION_CAPTURE;
const baseURL = process.env.FOLDLANE_PRESENTATION_ORIGIN;
if (baseURL) test.use({ baseURL });
test.use({ viewport: { width: 1024, height: 900 }, reducedMotion: "reduce" });

async function loadLunch(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore a shared lunch", exact: true }).click();
  await page.getByRole("button", { name: "Load shared lunch", exact: true }).click();
  await expect(page.locator(".fl-balance")).toHaveText("₹5,199.99");
}

async function screenshot(region: Locator, name: string, theme: string, width: number) {
  if (!capture) return;
  await mkdir(capture, { recursive: true });
  await region.screenshot({ path: capture + "/" + name + "-" + width + "-" + theme + ".png" });
}

async function inspectAmounts(page: Page, values: Locator, name: string, theme: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const failures = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const rendered = await values.evaluateAll(nodes => nodes.map(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = [...range.getClientRects()];
      const element = node.getBoundingClientRect();
      const outside = text.some(rect => rect.left < Math.max(0, element.left) - 1 ||
        rect.right > Math.min(innerWidth, element.right) + 1);
      return {
        text: node.textContent, lines: new Set(text.map(rect => Math.round(rect.top))).size, outside,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    }));
    for (const row of rendered) {
      if (row.lines !== 1 || row.outside || row.overflow > 0) failures.push({ width, ...row });
    }
    if (width === 1024 || (width === 320 && name === "funded-goal")) {
      await screenshot(page.getByRole("region", { name: "Goal progress" }), name, theme, width);
    }
  }
  expect(failures, theme + " " + name + " amounts").toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  test("Goal amounts remain on one line across rail and layout breakpoints in " + theme, async ({ page }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: theme });
    await loadLunch(page);
    await page.goto("/goals/detail/?id=trip-fund");
    const progress = page.getByRole("region", { name: "Goal progress" });
    const values = progress.locator(".pl-goal-detail-amount dd");
    await expect(values).toHaveText(["₹1,200.00", "₹5,000.00"]);
    await inspectAmounts(page, values, "goal", theme);

    await page.goto("/");
    await page.getByRole("button", { name: "Receive money", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount in rupees").fill("100000");
    await dialog.getByRole("button", { name: "Review payment", exact: true }).click();
    await dialog.getByRole("button", { name: "Confirm simulated payment", exact: true }).click();
    await dialog.getByRole("button", { name: "Return home", exact: true }).click();
    await page.goto("/goals/");
    await page.getByRole("button", { name: "Create goal", exact: true }).click();
    await dialog.getByLabel("Goal name").fill("International rail and exhibition passes");
    await dialog.getByLabel("Target in rupees").fill("100000");
    await dialog.getByRole("button", { name: "Create goal", exact: true }).click();
    await progress.getByRole("button", { name: "Add money", exact: true }).click();
    await dialog.getByLabel("Amount in rupees").fill("100000");
    await dialog.getByRole("button", { name: "Review contribution", exact: true }).click();
    await dialog.getByRole("button", { name: "Confirm contribution", exact: true }).click();
    await expect(values).toHaveText(["₹1,00,000.00", "₹1,00,000.00"]);
    await inspectAmounts(page, values, "funded-goal", theme);
    await page.getByRole("link", { name: "Back to goals", exact: true }).click();
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const goal = page.getByRole("link", { name: /International rail and exhibition passes/ });
      await expect(goal).toContainText("₹1,00,000.00 of ₹1,00,000.00");
      expect(await goal.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    }
  });

  test("Activity keeps closed native options legible and combines keyboard filters with search in " + theme, async ({ page }) => {
    test.setTimeout(60_000);
    const failures = [];
    await page.emulateMedia({ colorScheme: theme });
    await loadLunch(page);
    await page.goto("/activity/");
    const type = page.getByRole("combobox", { name: "Transaction type", exact: true });
    const category = page.getByRole("combobox", { name: "Spending category", exact: true });
    await expect(page.getByRole("searchbox", { name: "Search transactions" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      if (width <= 760 && !await type.isVisible()) await page.getByRole("button", { name: /^Filters/ }).click();
      const options = await page.locator(".fl-filter-fields select").evaluateAll(nodes => nodes.map(node => {
        const select = node as HTMLSelectElement;
        const probe = select.cloneNode(false) as HTMLSelectElement;
        probe.removeAttribute("id");
        Object.assign(probe.style, { position: "absolute", left: "-4000px", width: "max-content", visibility: "hidden" });
        for (const option of select.options) probe.append(option.cloneNode(true));
        select.after(probe);
        const required = probe.getBoundingClientRect().width;
        probe.remove();
        return {
          label: select.labels?.[0]?.textContent, value: select.selectedOptions[0]?.textContent,
          assigned: select.getBoundingClientRect().width, required,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      }));
      for (const option of options) {
        if (option.assigned < option.required || option.overflow > 0) failures.push({ width, theme, ...option });
      }
      if ([768, 1024].includes(width)) await screenshot(page.locator(".fl-record-filters"), "activity", theme, width);
    }
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(type).toHaveValue("all");
    await expect(category).toHaveValue("all");
    await expect(type).toMatchAriaSnapshot('- combobox "Transaction type":\n  - option "All transaction types" [selected]');
    await expect(category).toMatchAriaSnapshot('- combobox "Spending category":\n  - option "All spending categories" [selected]');
    await category.focus();
    await expect(category).toBeFocused();
    await expect(category).toHaveCSS("outline-style", "solid");
    await category.press("End");
    await expect(category).not.toHaveValue("all");
    await category.press("Home");
    await expect(category).toHaveValue("all");
    await category.selectOption("dining");
    await type.selectOption("purchase");
    await page.getByRole("searchbox", { name: "Search transactions" }).fill("lake cafe");
    await expect(page.getByRole("region", { name: "Transaction records" }).getByRole("link")).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Transaction records" }).getByRole("link", { name: /Lake Café/ })).toBeVisible();
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    expect(failures, "Every native option fits its closed select").toEqual([]);
  });
}
