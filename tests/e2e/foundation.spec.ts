import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function review(page: Page, amount: string) {
  await page.goto('/');
  await page.getByRole('button',{name:'Send money'}).click();
  await page.getByLabel('Payment method').selectOption('merchant');
  await page.getByLabel('Amount in rupees').fill(amount);
  await page.getByRole('button',{name:'Review payment'}).click();
  await expect(page.getByRole('button',{name:'Confirm simulated payment'})).toBeVisible();
}
test('persisted review survives reload, receipt downloads, direct and offline detail survives restart', async ({page,context}, info) => {
  test.setTimeout(60_000);
  await review(page,'900.01');
  await page.reload();
  await page.getByRole('button',{name:'Confirm simulated payment'}).click();
  await page.getByRole('link',{name:'View receipt'}).click();
  await expect(page.getByText('Lake Café',{exact:true}).first()).toBeVisible();
  const detail = page.url();
  await page.goto('/install/'); await expect(page.getByRole('status')).toContainText('Available offline',{timeout:30_000});
  await context.setOffline(true);
  const other = await context.newPage();
  await other.goto(detail);
  const downloadPromise=other.waitForEvent('download');
  await other.getByRole('button',{name:'Download PDF receipt'}).click();
  const download=await downloadPromise;
  const receipt = info.outputPath('sample-receipt.pdf');
  await download.saveAs(receipt);
  expect((await readFile(receipt)).subarray(0,4).toString()).toBe('%PDF');
  await other.goto('/');
  await expect(other.locator('.fl-balance')).toHaveText('₹5,099.99');
});
test('competing windows cannot overdraw a wallet',async({context,page})=>{
  const second=await context.newPage();
  await review(page,'4000'); await review(second,'4000');
  await Promise.all([page,second].map(tab=>tab.getByRole('button',{name:'Confirm simulated payment'}).click()));
  await expect.poll(async()=>Number(await page.getByRole('link',{name:'View receipt'}).count())+Number(await second.getByRole('link',{name:'View receipt'}).count())).toBe(1);
  await page.goto('/'); await expect(page.locator('.fl-balance')).toHaveText('₹2,000.00');
});
for (const entry of [{path:'spaces',kind:'space',name:'Tea club'},{path:'goals',kind:'goal',name:'Train tickets'}]) {
  test('user-created '+entry.kind+' opens directly in a fresh tab',async({page,context})=>{
    await page.goto('/'+entry.path+'/');
    await page.getByRole('button',{name:'Create '+entry.kind}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel(entry.kind+' name',{exact:false}).fill(entry.name);
    if(entry.kind==='goal') await dialog.getByLabel('Target in rupees').fill('1200.50');
    await dialog.getByRole('button',{name:'Create '+entry.kind}).click();
    await expect(page).toHaveURL(/detail\/\?id=.+/);
    const other=await context.newPage();await other.goto(page.url());await other.reload();
    await expect(other.getByText(entry.name,{exact:true}).first()).toBeVisible();
  });
}
test('sample and uploaded QR decode locally, invalid and denied inputs recover',async({page})=>{
  await page.addInitScript(()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>{throw new DOMException('Denied','NotAllowedError');}}});});
  await page.goto('/scan/');
  await page.getByRole('button',{name:'Read sample'}).click();
  await expect(page.getByRole('status')).toContainText('Verified demo recipient');
  await page.getByLabel('Upload a QR image').setInputFiles('public/brand/icon-192.png');
  await expect(page.getByRole('status')).toContainText('No QR code');
  await page.getByLabel('Upload a QR image').setInputFiles('public/brand/lake-cafe-qr.png');
  await expect(page.getByRole('status')).toContainText('Verified demo recipient');
  await page.getByRole('button',{name:'Use camera'}).click();
  await expect(page.getByRole('status')).toContainText('permission denied');
});
test('unsupported camera and foreign payment payload have alternatives',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:undefined}));
  await page.goto('/scan/');await page.getByRole('button',{name:'Use camera'}).click();
  await expect(page.getByRole('status')).toContainText('unavailable');
  await page.getByLabel('Upload a QR image').setInputFiles('tests/e2e/fixtures/unsupported-qr.png');
  await expect(page.getByRole('status')).toContainText('outside the Foldlane demo');
});
test('keyboard focus, sheet dismissal, reduced motion and explicit theme persist',async({page})=>{
  await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});await page.goto('/');
  await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Skip to content'})).toBeFocused();
  const open=page.getByRole('button',{name:'Appearance',exact:true}); await open.focus();await page.keyboard.press('Enter');
  await page.getByLabel('Dark',{exact:true}).check();await page.keyboard.press('Escape');
  await expect(open).toBeFocused();await page.reload();await expect(page.locator('.fl-shell')).toHaveAttribute('data-theme','dark');
  await expect.poll(()=>page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
});
