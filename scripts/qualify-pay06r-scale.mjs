// Adapted from the PAY-06 audit at 57c867c. Keep the dataset, timings and locator endpoints comparable.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { arch, cpus, platform, totalmem } from 'node:os';
import { chromium, expect } from '@playwright/test';

const path = process.argv[2] ?? 'evidence/pay06r/after';
const origin = process.argv[3] ?? 'http://127.0.0.1:4317';
const profiles = process.argv[4] ?? 'test-results/pay06r-scale-profiles';
await Promise.all([mkdir(path,{recursive:true}),mkdir(profiles,{recursive:true})]);
const viewport = { width: 1440, height: 900 };
const build = (await (await fetch(origin + '/sw.js')).text()).match(/prefix \+ '([a-f0-9]+)'/)[1];
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const format = paise => money.format(paise / 100);
const browser = await chromium.launch();
const report = { build, browser: browser.version(), viewport, host: { cpu: cpus()[0]?.model,
  logicalCPUs: cpus().length, ramGiB: Math.round(totalmem() / 2 ** 30), platform: platform(), arch: arch(), node: process.version },
method: 'Loopback static export. Service worker blocked. HTTP cache explicitly disabled via CDP. 5 full document loads per route (first and 4 repetitions) within one populated browser context per dataset. Node wall-clock includes locator round trips. 30 exact reference searches and 10 filter changes on the populated Activity page. CPU sampling runs separately to avoid biasing timings.', datasets: [] };

function summary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return { samples: values.map(Math.round), median: Math.round(sorted[Math.floor(sorted.length / 2)]),
    ...(values.length >= 20 ? { p95: Math.round(sorted[Math.ceil(0.95 * values.length) - 1]) } : {}), max: Math.round(sorted.at(-1)) };
}

async function seed(page, records) {
  return page.evaluate(count => new Promise((resolve, reject) => {
    const open = indexedDB.open('foldlane-demo');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('wallet', 'readwrite');
      const store = tx.objectStore('wallet');
      const load = store.get('ledger');
      let result;
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      load.onsuccess = () => {
        const doc = load.result;
        const start = Date.parse('2026-12-05T04:30:00Z');
        let day = 0;
        let gross = 0;
        let personal = 0;
        const append = (id, command, reference) => {
          const at = new Date(start + day * 86_400_000 + (doc.journal.length + 1) * 1000).toISOString();
          doc.intents.push({ id, command, reference, status: 'committed', createdAt: at });
          doc.journal.push(id);
          return at;
        };
        for (let index = 0; index < count - 2; index++) {
          const atDay = Math.floor(index * 90 / (count - 2));
          if (day !== atDay) {
            const key = new Date(start + atDay * 86_400_000).toISOString().slice(0, 10);
            append('day-' + atDay, { kind: 'advance-day', day: key }, key);
            doc.scenarioDay = key;
            day = atDay;
          }
          const merchant = index % 3 ? 'corner-books' : 'lake-cafe';
          const transfer = index % 5 === 0;
          const amount = 17 + index % 37;
          const id = 'performance-' + String(index).padStart(5, '0');
          const reference = 'record-' + id;
          const command = transfer ? { kind: 'transfer', amount, rail: 'contact', contactId: '02' } : { kind: 'purchase', amount, merchant };
          const at = append(id, command, reference);
          doc.transactions.push({ id: reference, status: 'completed', at, amount, kind: transfer ? 'transfer-out' : 'purchase',
            party: transfer ? 'Dev' : merchant === 'lake-cafe' ? 'Lake Café' : 'Corner Books',
            ...(transfer ? { payment: { rail: 'contact', contactId: '02', handle: 'dev@foldlane-demo', walletName: 'Mira' } } : {}),
            postings: [{ account: 'available', delta: -amount }, { account: 'external', delta: amount }] });
          gross += amount;
          if (!transfer) personal += amount;
        }
        doc.revision = doc.journal.length;
        store.put(doc, 'ledger');
        result = { count, gross, personal, available: 600_000 - gross, journal: doc.journal.length };
      };
    };
  }), records);
}

try {
  for (const count of [100, 1000, 5002, 10000]) {
    console.log('Measuring', count);
    const context = await browser.newContext({ baseURL: origin, viewport, serviceWorkers: 'block' });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      await page.addInitScript(() => {
        const original = IDBObjectStore.prototype.get;
        window.readTimes = [];
        IDBObjectStore.prototype.get = function measure(...args) {
          const start = performance.now();
          const result = original.apply(this, args);
          if (this.name === 'wallet' && args[0] === 'ledger') {
            result.addEventListener('success', () => window.readTimes.push(performance.now() - start), { once: true });
          }
          return result;
        };
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await page.goto('/');
      await page.locator('.fl-balance').waitFor();
      const fixture = await seed(page, count);
      const row = { ...fixture };
      const routes = {
        '/': ['home', page.locator('.fl-balance')],
        '/activity/': ['activity', page.getByRole('region', { name: 'Transaction records' })],
        '/insights/': ['insights', page.getByRole('region', { name: 'Spending comparison' })],
      };
      for (const [url, [name, ready]] of Object.entries(routes)) {
        const values = [], reads = [];
        for (let trial = 0; trial < 5; trial++) {
          const start = performance.now();
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await ready.waitFor();
          values.push(performance.now() - start);
          reads.push(...await page.evaluate(() => window.readTimes));
        }
        row[name] = { elapsedMs: summary(values), indexedDbGetMs: summary(reads),
          domElements: await page.locator('*').count(), browserTimings: await page.evaluate(() => ({
            fcpMs: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0),
            transferBytes: performance.getEntriesByType('resource').reduce((sum, item) => sum + item.transferSize, 0),
          })) };
        if (name === 'home') await expect(ready).toHaveText(format(fixture.available));
        if (name === 'activity') {
          const countLabel = page.getByText(count + ' records',{exact:true});
          await expect(countLabel).toBeVisible();
          const pageRows = await page.locator('.fl-list-row').count();
          // The unmodified baseline renders every row. The remediation renders pages of 50.
          assert.ok(pageRows === count || pageRows === Math.min(count,50));
          if (pageRows < count) {
            await page.getByRole('button',{name:'Next page',exact:true}).click();
            await expect(page.getByRole('navigation',{name:'Record pages'})).toContainText('Showing 51');
            const source = page.locator('.fl-list-row').first();
            const href = await source.getAttribute('href');
            await source.click();
            await page.getByRole('link',{name:'Back to activity',exact:true}).click();
            await expect(page.getByRole('navigation',{name:'Record pages'})).toContainText('Showing 51');
            await expect(page.locator('.fl-list-row').first()).toHaveAttribute('href',href);
            await page.getByRole('button',{name:'Previous page',exact:true}).click();
          }
        }
        if (name === 'insights') {
          assert.equal(await ready.locator('dd').count(), 2);
          for (const [label, total] of [['Wallet outflow', fixture.gross], ['Personal spending', fixture.personal]]) {
            const amount = ready.locator('dl div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
            await expect(amount).toHaveText(format(total));
          }
          const pagination = page.getByRole('navigation',{name:'Record pages'});
          if (await pagination.count()) {
            const entries = page.locator('.pl-insight-entries > ul > li');
            assert.equal(await entries.count(),50);
            await pagination.getByRole('button',{name:'Next page'}).click();
            await expect(pagination).toContainText('Showing 51');
            await pagination.getByRole('button',{name:'Previous page'}).click();
          }
          const category = page.getByRole('button', { name: /Dining/ }).first();
          if (await category.count()) {
            const start = performance.now();
            await category.click();
            row.insights.categoryInteractionMs = Math.round(performance.now() - start);
          }
        }
      }

      await page.goto('/activity/');
      const region = routes['/activity/'][1];
      await region.waitFor();
      const search = page.getByRole('searchbox', { name: 'Search transactions' });
      const searches = [];
      for (let trial = 0; trial < 30; trial++) {
        const id = 'record-performance-' + String(trial * 3).padStart(5, '0');
        const start = performance.now();
        await search.fill(id);
        await region.locator(`a[href$="${id}"]`).waitFor();
        assert.equal(await region.locator('.fl-list-row').count(), 1);
        searches.push(performance.now() - start);
      }
      row.searchMs = summary(searches);
      await search.fill('Dev');
      const direction = page.getByLabel('Direction');
      const filter = [];
      for (let trial = 0; trial < 10; trial++) {
        const start = performance.now();
        const filterOut = trial % 2 === 0;
        await direction.selectOption(filterOut ? 'incoming' : 'outgoing');
        if (filterOut) await page.getByText('No matching transactions.', { exact: true }).waitFor();
        else await region.locator('.fl-list-row').first().waitFor();
        filter.push(performance.now() - start);
      }
      row.filterByDirectionWhileSearchingMs = summary(filter);

      if (count === 5002) {
        await search.fill('');
        await direction.selectOption('all');
        for (const [name, url] of [['activity', '/activity/'], ['insights', '/insights/']]) {
          await cdp.send('Profiler.enable');
          await cdp.send('Profiler.start');
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await routes[url][1].waitFor();
          const { profile } = await cdp.send('Profiler.stop');
          await writeFile(`${profiles}/${name}-5002.cpuprofile`, JSON.stringify(profile));
          const frames = new Map(profile.nodes.map(node => [node.id, node.callFrame]));
          const samples = new Map();
          for (const id of profile.samples ?? []) samples.set(id, (samples.get(id) ?? 0) + 1);
          row[name].profileTopSelfSamples = [...samples].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([id, sampleCount]) => ({ ...frames.get(id), sampleCount }));
        }
      }
      const writes = [];
      await page.goto('/');
      for (let trial = 0; trial < 3; trial++) {
        await page.getByRole('button', { name: 'Send money', exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel('Payment method').selectOption('merchant');
        await dialog.getByLabel('Amount in rupees').fill('0.01');
        const start = performance.now();
        await dialog.getByRole('button', { name: 'Review payment' }).click();
        const confirm = dialog.getByRole('button', { name: 'Confirm simulated payment' });
        await confirm.waitFor();
        const prepared = performance.now();
        await confirm.click();
        await dialog.getByRole('link', { name: 'View receipt' }).waitFor();
        writes.push({ prepareMs: Math.round(prepared - start), commitAndRefreshMs: Math.round(performance.now() - prepared) });
        await dialog.getByRole('button', { name: 'Close dialog' }).click();
      }
      await expect(page.locator('.fl-balance')).toHaveText(format(fixture.available - 3));
      row.financialWrites = writes;
      report.datasets.push(row);
    } catch (error) {
      report.datasets.push({ count, error: String(error) });
      process.exitCode = 1;
    } finally {
      await context.close();
      await writeFile(path + '/scale.json', JSON.stringify(report, null, 2) + '\n');
    }
  }
} finally { await browser.close(); }
