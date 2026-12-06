import { chromium, firefox, webkit } from 'playwright';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const outcomes=[];
for (const engine of [chromium, firefox, webkit]) {
  const row={engine:engine.name(),result:'failed'}; outcomes.push(row);
  let browser;
  try {
    browser=await engine.launch(); row.version=browser.version();
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(12000);
    await page.goto('http://127.0.0.1:4317/');
    await page.getByRole('button',{name:'Send money'}).click();
    await page.getByLabel('Amount in rupees').fill('80.25');
    await page.getByRole('button',{name:'Review payment'}).click();
    await page.getByRole('button',{name:'Confirm simulated payment'}).click();
    await page.getByRole('link',{name:'View receipt'}).click();
    await page.getByRole('button',{name:'Download PDF receipt'}).waitFor();
    await page.reload();await page.getByRole('button',{name:'Download PDF receipt'}).waitFor();
    await page.goto('http://127.0.0.1:4317/'); await page.locator('.fl-wallet-panel').waitFor();
    assert.equal(await page.locator('.fl-balance').textContent(),'₹5,919.75');
    const sizes=await page.locator('.fl-mobile-nav a, .fl-mobile-nav button, .fl-quick-actions a, .fl-quick-actions button, .fl-mobile-tools').evaluateAll(nodes=>nodes.map(node=>({control:node.textContent?.trim()||node.getAttribute('aria-label'),width:Math.round(node.getBoundingClientRect().width),height:Math.round(node.getBoundingClientRect().height)})));
    row.primaryTouchTargets=sizes;
    assert(sizes.every(item=>item.height>=44 && item.width>=44));
    if (process.argv.includes('--pay04') || process.argv.includes('--pay05')) {
      await page.getByRole('button',{name:'Explore a shared lunch'}).click();
      await page.getByRole('button',{name:'Load shared lunch'}).click();
      await page.getByRole('link',{name:'View shared expense'}).click();
      const expense=page.getByRole('article',{name:'Lake Café'});
      await expense.getByText('Partially settled',{exact:true}).waitFor();
      assert.match(await expense.innerText(),/₹300\.01/);
      await page.goto('http://127.0.0.1:4317/insights/');
      const comparison=page.getByRole('region',{name:'Spending comparison'});
      await comparison.waitFor();
      assert.match(await comparison.innerText(),/₹900\.01/);
      assert.match(await comparison.innerText(),/₹300\.01/);
      await page.goto('http://127.0.0.1:4317/goals/detail/?id=trip-fund');
      const goal=page.getByRole('region',{name:'Goal progress'});
      await goal.waitFor();
      assert.match(await goal.innerText(),/24% funded/);
      row.sharedJourney=['Spaces: ₹300.01 personal, partial repayment','Insights: ₹900.01 gross and ₹300.01 personal','Goals: 24% funded'];
    }
    if (process.argv.includes('--pay05')) {
      await page.goto('http://127.0.0.1:4317/recurring/');
      await page.getByRole('button',{name:'Schedule a payment'}).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Recipient').selectOption('corner-books');
      await dialog.getByLabel('Amount in rupees').fill('120.01');
      await dialog.getByLabel('First due date').fill('2026-12-05');
      await dialog.getByRole('button',{name:'Create schedule'}).click();
      const pending = page.getByRole('region',{name:'Ready for review'});
      await pending.getByRole('button',{name:'Review payment'}).click();
      await dialog.getByRole('button',{name:'Confirm simulated payment'}).click();
      await page.getByRole('link',{name:'View payment receipt'}).first().waitFor();
      await page.goto('http://127.0.0.1:4317/rewards/');
      await page.getByRole('button',{name:'Claim ₹9.00'}).click();
      await dialog.getByRole('button',{name:'Confirm cashback claim'}).click();
      await page.getByRole('status').filter({hasText:'₹9.00 cashback is in your wallet.'}).waitFor();
      await page.goto('http://127.0.0.1:4317/notifications/');
      await page.getByRole('article',{name:'Recurring payment completed'}).waitFor();
      await page.getByRole('article',{name:'Cashback received'}).waitFor();
      await page.getByRole('button',{name:'Mark all as read'}).click();
      await page.getByRole('status').filter({hasText:'0 unread notifications'}).waitFor();
      await page.reload();
      await page.getByRole('status').filter({hasText:'0 unread notifications'}).waitFor();
      row.releaseJourney=['Recurring: ₹120.01 paid','Rewards: ₹9.00 claimed','Notifications: all read after refresh'];
    }
    row.result='passed';
  } catch(err){row.error=String(err).slice(0,1200);}
  finally{await browser?.close();}
}
await writeFile(process.argv[2] ?? 'evidence/browser-smoke.json',JSON.stringify(outcomes,null,2));
console.log(JSON.stringify(outcomes,null,2));
if(outcomes.some(x=>x.result!=='passed'))process.exitCode=1;
