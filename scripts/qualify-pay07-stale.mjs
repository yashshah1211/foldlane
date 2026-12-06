// Re-run the nine PAY-06V scenarios with the same raw IndexedDB and fresh-posting assertions.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const results = [];
const browser = await chromium.launch();
const baseURL = process.argv[3] ?? 'http://127.0.0.1:4317';
const output = process.argv[2] ?? 'evidence/pay07';
await mkdir(output, { recursive: true });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const goalPath = '/goals/detail/?id=trip-fund';
const quote = '123.45';

async function envelope(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('foldlane-demo');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('wallet', 'readonly');
      const record = tx.objectStore('wallet').get('ledger');
      tx.oncomplete = () => { db.close(); resolve(record.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}

async function prepare(page, operation, allocation) {
  const dialog = page.getByRole('dialog');
  if (operation === 'closure') {
    await button(page, 'Close goal').click();
    await dialog.getByRole('checkbox', { name: 'Return ' + allocation + ' to available funds' }).check();
    return button(dialog, 'Return funds and close');
  }
  await button(page, operation === 'contribution' ? 'Add money' : 'Withdraw money').click();
  await dialog.getByLabel('Amount in rupees').fill(quote);
  await button(dialog, 'Review ' + operation).click();
  return button(dialog, 'Confirm ' + operation);
}

async function wallet(page, amounts, unread) {
  await expect(page.locator('.fl-balance')).toHaveText(amounts[0]);
  await expect(page.locator('.fl-balance-breakdown dd')).toHaveText(amounts.slice(1));
  await expect(page.locator('.fl-update-button')).toHaveAttribute('aria-label', unread === 0 ? 'Notifications' : /Notifications, [1-9][0-9]* unread/);
}

try {
  for (const operation of ['contribution', 'withdrawal', 'closure']) {
    for (const mode of ['synchronized reset', 'quiet reset', 'quiet example replacement']) {
      const context = await browser.newContext({ baseURL, viewport: { width: 1100, height: 900 } });
      const row = { operation, mode };
      results.push(row);
      try {
        const owner = await context.newPage();
        await owner.goto('/');
        const controls = owner.getByRole('dialog');
        await button(owner, 'Send money').click();
        await controls.getByLabel('Amount in rupees').fill('1');
        await button(controls, 'Review payment').click();
        await button(controls, 'Confirm simulated payment').click();
        await button(controls, 'Return home').click();
        const old = await context.newPage();
        if (mode.startsWith('quiet')) {
          await old.addInitScript(() => {
            Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
            for (const [target, disabled] of [[window, ['focus', 'pageshow']], [document, ['visibilitychange']]]) {
              const subscribe = target.addEventListener.bind(target);
              target.addEventListener = (type, listener, options) => {
                if (!disabled.includes(type)) subscribe(type, listener, options);
              };
            }
          });
        }
        await old.goto(goalPath);
        const bell = old.locator('.fl-update-button');
        await expect(bell).toHaveAttribute('aria-label', 'Notifications, 1 unread');
        const original = await envelope(owner);
        const confirm = await prepare(old, operation, '₹1,000.00');
        const isExample = mode.endsWith('replacement');
        if (isExample) {
          await button(owner, 'Explore a shared lunch').click();
          await button(controls, 'Load shared lunch').click();
        } else {
          await owner.locator('.fl-profile').click();
          await button(controls, 'Reset demo').click();
          await button(controls, 'Reset demo').click();
        }
        const expected = isExample ? ['₹5,199.99', '₹1,200.00', '₹6,399.99'] : ['₹6,000.00', '₹1,000.00', '₹7,000.00'];
        await wallet(owner, expected, isExample ? 1 : 0);
        const before = await envelope(owner);
        assert.notEqual(before.walletId, original.walletId);
        await expect(bell).toHaveAttribute('aria-label', mode === 'synchronized reset' ? 'Notifications' : 'Notifications, 1 unread');
        await confirm.click();
        const alert = old.getByRole('dialog').getByRole('alert');
        await expect(alert).toContainText(/wallet was reset or replaced/i);
        await expect(alert).toContainText(/review|reopen/i);
        row.recovery = (await alert.innerText()).trim();
        const after = await envelope(owner);
        assert.deepEqual(after, before, 'A stale approval must leave the entire persisted envelope unchanged');
        await owner.reload();
        await wallet(owner, expected, isExample ? 1 : 0);
        await owner.goto('/rewards/');
        await expect(button(owner, 'Claim ₹9.00')).toHaveCount(isExample ? 1 : 0);
        await owner.goto(goalPath);
        const progress = owner.getByRole('region', { name: 'Goal progress' });
        await expect(progress).toContainText(expected[1]);
        await expect(progress).not.toContainText('Closed');
        const fresh = await prepare(owner, operation, expected[1]);
        await fresh.click();
        await expect(owner.getByRole('dialog')).toHaveCount(0);
        const afterFresh = await envelope(owner);
        assert.equal(afterFresh.transactions.length, before.transactions.length + 1);
        const posting = afterFresh.transactions.at(-1);
        assert.equal(posting.amount, operation === 'closure' ? (isExample ? 120000 : 100000) : 12345);
        assert.equal(posting.kind, operation === 'contribution' ? 'goal-contribution' : 'goal-withdrawal');
        if (operation === 'closure') await expect(progress).toContainText('Closed');
        row.status = 'PASS';
        row.unchangedWallet = expected;
        row.unchangedTransactions = before.transactions.length;
        row.unchangedRevision = before.revision;
        row.freshPosting = { kind: posting.kind, amount: posting.amount };
      } catch (error) {
        row.status = 'FAIL';
        row.error = String(error);
        process.exitCode = 1;
      } finally {
        console.log(operation, mode, row.status);
        await context.close();
        await writeFile(output + '/stale-financial-reviews.json', JSON.stringify(results, null, 2) + '\n');
      }
    }
  }
} finally { await browser.close(); }
