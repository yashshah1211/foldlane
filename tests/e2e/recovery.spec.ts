import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';

test('closing and restarting Chromium preserves committed money and actual offline routes', async () => {
  test.setTimeout(60000);
  const profile=await mkdtemp(join(tmpdir(),'foldlane-restart-'));
  const baseURL='http://127.0.0.1:4317';
  let browser=await chromium.launchPersistentContext(profile,{baseURL});
  try {
    let page=await browser.newPage();
    await page.goto('/scan/');
    await page.getByRole('button',{name:'Read sample'}).click();
    await page.getByRole('link',{name:'Review demo payment'}).click();
    await page.getByLabel('Amount in rupees').fill('99.99');
    await page.getByRole('button',{name:'Review payment'}).click();
    await page.getByRole('button',{name:'Confirm simulated payment'}).click();
    await page.getByRole('link',{name:'View receipt'}).click();
    await page.getByRole('button',{name:'Download PDF receipt'}).waitFor();
    const receipt=page.url();
    await page.goto('/install/');await expect(page.getByRole('status')).toContainText('Available offline',{timeout:30000});
    await browser.close();
    browser=await chromium.launchPersistentContext(profile,{baseURL,offline:true});
    page=await browser.newPage();await page.goto(receipt);
    await expect(page.getByRole('button',{name:'Download PDF receipt'})).toBeVisible();
    await page.goto('/');await expect(page.locator('.fl-balance')).toHaveText('₹5,900.01');
    await page.goto('/studio/signal/?view=insights&theme=dark');
    await expect(page.getByRole('heading',{name:'Spending insights'})).toBeVisible();
  } finally {
    await browser.close();
    await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});

for(const direction of ['paper','signal','folio']) {
  test(direction+' preview supports editing, review, attribution and return to the wallet',async({page})=>{
    await page.goto('/studio/'+direction+'/');
    await page.getByRole('button',{name:'Make a payment'}).click();
    await page.getByLabel('Amount in rupees').fill('29.81');
    await page.getByRole('button',{name:'Review payment'}).click();
    await expect(page.locator('.fds-ticket-total')).toHaveText('₹29.81');
    await page.getByRole('button',{name:'Preview confirmation'}).click();
    await expect(page.getByRole('heading',{name:'Payment confirmation'})).toBeVisible();
    await page.getByRole('link',{name:'Shared expenses'}).click();
    await page.getByRole('button',{name:'See spending insights'}).click();
    await page.getByRole('button',{name:'Wallet outflow'}).click();
    await expect(page.locator('.fds-ticket-total')).toHaveText('₹2,440.01');
    await page.getByRole('link',{name:'Back to wallet'}).click();
    await expect(page.locator('.fl-balance')).toHaveText('₹6,000.00');
  });
}
