// Install the production export in a disposable full-Chromium profile and exercise its worker lifecycle.
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const evidence = process.argv[2] ?? 'evidence';
const origin = 'http://127.0.0.1:4378';
const manifestId = origin + '/';
const releaseRoot = path.resolve('out');
const baseline = process.argv[3];
const expectedSchema = Number(process.argv[4] ?? 6);
const exportRoot = baseline ? path.resolve(baseline) : releaseRoot;
const files = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml', '.png':'image/png', '.woff2':'font/woff2', '.txt':'text/plain' };
const originalWorker = await readFile(path.join(exportRoot, 'sw.js'), 'utf8');
const cacheVersion = originalWorker.match(/const cacheName = prefix \+ '([^']+)';/)?.[1];
assert.ok(cacheVersion, 'The static export must contain a build-stamped worker.');
const nextWorker = baseline ? await readFile(path.join(releaseRoot,'sw.js'),'utf8')
  : originalWorker.replace("prefix + '" + cacheVersion + "'","prefix + '" + cacheVersion + "-qualification'");
const nextVersion = nextWorker.match(/const cacheName = prefix \+ '([^']+)';/)?.[1];
assert.ok(nextVersion && nextVersion !== cacheVersion,'The update must have a distinct cache identifier.');
let serveUpdate = false;
const server = http.createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, origin).pathname);
    const root = serveUpdate && baseline ? releaseRoot : exportRoot;
    const location = path.resolve(root, '.' + pathname);
    if (location !== root && !location.startsWith(root + path.sep)) {
      response.writeHead(404).end(); return;
    }
    const file = (await stat(location)).isDirectory() ? path.join(location, 'index.html') : location;
    const body = serveUpdate && pathname === '/sw.js' ? nextWorker : await readFile(file);
    response.writeHead(200, {'Content-Type':files[path.extname(file)] ?? 'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve, reject) => server.once('error', reject).listen(4378, '127.0.0.1', resolve));
await mkdir(evidence, {recursive:true});
const report = { build:baseline ? nextVersion : cacheVersion, ...(baseline ? {rebuiltBaseline:cacheVersion} : {}),
  origin, command:'node scripts/qualify-install.mjs', platform:process.platform, architecture:process.arch, checks:[], physicalDevices:[] };
let context, control, installed = false;
async function check(name, task) {
  console.log('Checking ' + name);
  try {
    const observation = await task();
    report.checks.push({name, result:'pass', observation});
  } catch (error) {
    report.checks.push({name, result:'fail', error:String(error)});
    process.exitCode = 1;
  }
  console.log(JSON.stringify(report.checks.at(-1)));
  await writeFile(path.join(evidence,'install.json'),JSON.stringify(report,null,2)+'\n');
}
try {
  context = await chromium.launchPersistentContext('', { executablePath:chromium.executablePath(), headless:true, viewport:{width:1140,height:820}, serviceWorkers:'allow' });
  const browser = context.browser();
  assert.ok(browser, 'Expected a full Chromium persistent browser.');
  report.browser = browser.version();
  report.launchDisplayPreference='standalone';
  report.browserMode='full Chromium headless';
  context.setDefaultTimeout(20000);
  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(origin);
  await page.getByRole('heading', {name:'Hello, Mira.'}).waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {timeout:60000});
  control = await browser.newBrowserCDPSession();
  const pageControl = await context.newCDPSession(page);
  await check('Manifest and browser installability', async () => {
    const data = await pageControl.send('Page.getAppManifest');
    const parsed = JSON.parse(data.data);
    assert.deepEqual(data.errors, []);
    assert.equal(parsed.display,'standalone');
    assert.equal(parsed.id,'/');
    for (const [name, size, purpose] of [['icon-192',192,'any'],['icon-512',512,'any'],['maskable-512',512,'maskable']]) {
      const icon = parsed.icons.find(item=>item.src.endsWith('/'+name+'.png'));
      assert.equal(icon.sizes,size+'x'+size);
      assert.equal(icon.purpose,purpose);
      const bytes = await readFile(path.join(exportRoot,'brand',name+'.png'));
      assert.equal(bytes.readUInt32BE(16),size);
      assert.equal(bytes.readUInt32BE(20),size);
    }
    const {installabilityErrors} = await pageControl.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors, []);
    return {manifestId, manifestUrl:data.url, display:parsed.display, installabilityErrors};
  });
  await check('Install in disposable Chromium profile', async () => {
    await control.send('PWA.install', {manifestId, installUrlOrBundleUrl:manifestId});
    installed = true;
    return await control.send('PWA.getOsAppState', {manifestId});
  });
  async function launchStandalone(captureName) {
      await control.send('PWA.changeAppUserSettings',{manifestId,displayMode:'standalone'});
      const {targetInfos:before} = await control.send('Target.getTargets',{filter:[{}]});
      const existingIds = new Set(before.map(item=>item.targetId));
      const launch = await control.send('PWA.launch', {manifestId});
      const appTarget = launch.targetId;
      let newPage;
      for(let attempt=0; attempt<30 && !newPage; attempt++) {
        const {targetInfos} = await control.send('Target.getTargets',{filter:[{}]});
        newPage = targetInfos.find(item=>item.type==='page' && !existingIds.has(item.targetId) && item.url.startsWith(origin));
        if(!newPage) await new Promise(r=>setTimeout(r,150));
      }
      assert.ok(newPage,'Chromium must expose the content page for the launched PWA tab target.');
      const targetId = newPage.targetId;
      const {sessionId} = await control.send('Target.attachToTarget',{targetId,flatten:false});
      let nextId = 0;
      async function call(method, params={}) {
        const id = ++nextId;
        return await new Promise((resolve,reject)=>{
          const timeout = setTimeout(()=>{control.off('Target.receivedMessageFromTarget',listen);reject(new Error('Timed out waiting for '+method));},15000);
          function listen(event) {
            if(event.sessionId!==sessionId) return;
            const response = JSON.parse(event.message);
            if(response.id!==id) return;
            clearTimeout(timeout);
            control.off('Target.receivedMessageFromTarget',listen);
            if(response.error) reject(new Error(response.error.message));
            else resolve(response.result);
          }
          control.on('Target.receivedMessageFromTarget',listen);
          control.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method,params})}).catch(err=>{
            clearTimeout(timeout);control.off('Target.receivedMessageFromTarget',listen);reject(err);
          });
        });
      }
      const expression = `(async()=>{for(let i=0;i<140;i++){if(document.querySelector('.fl-wallet-panel') && matchMedia('(display-mode: standalone)').matches) break; await new Promise(r=>setTimeout(r,70));}return {standalone:matchMedia('(display-mode: standalone)').matches, browser:matchMedia('(display-mode: browser)').matches,url:location.href,title:document.title, walletPresent:!!document.querySelector('.fl-wallet-panel'), theme:document.documentElement.dataset.foldlaneTheme ?? null, background:getComputedStyle(document.querySelector('.fl-shell') ?? document.documentElement).backgroundColor};})()`;
      const result = await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      assert.equal(result.result.value?.standalone,true, JSON.stringify(result.result.value));
      const capture = await call('Page.captureScreenshot',{format:'png'});
      await writeFile(path.join(evidence,captureName),Buffer.from(capture.data,'base64'));
      await control.send('Target.detachFromTarget',{sessionId});
      await control.send('Target.closeTarget',{targetId}).catch(()=>{});
      await control.send('Target.closeTarget',{targetId:appTarget}).catch(()=>{});
      return {targetId, ...result.result.value};
  }
  if (installed) await check('Launch installed window and check standalone display',()=>launchStandalone('install.standalone.png'));
  await check('Worker update waits during review and activates after clients close', async () => {
    let originalReceipt;
    if (baseline) {
      await page.getByRole('link',{name:'Set up demo profile',exact:true}).click();
      await page.getByRole('button',{name:'Start setup'}).click();
      await page.getByRole('radio',{name:'Kavya'}).check();
      await page.getByRole('button',{name:'Continue to wallet'}).click();
      await page.getByRole('radio',{name:/Practice wallet/}).check();
      await page.getByRole('radio',{name:'Savings goals'}).check();
      await page.getByRole('button',{name:'Open my wallet'}).click();
      await page.getByRole('heading',{name:'Hello, Kavya.'}).waitFor();
      await page.getByRole('button',{name:'Appearance',exact:true}).click();
      await page.getByRole('radio',{name:'Dark',exact:true}).check();
      await page.getByRole('button',{name:'Done'}).click();
      await page.getByRole('button',{name:'Send money'}).click();
      await page.getByLabel('Amount in rupees').fill('52.05');
      await page.getByRole('button',{name:'Review payment'}).click();
      await page.getByRole('button',{name:'Confirm simulated payment'}).click();
      const receiptLink = page.getByRole('link',{name:'View receipt'});
      await receiptLink.waitFor();
      originalReceipt = await receiptLink.getAttribute('href');
      await page.getByRole('button',{name:'Return home'}).click();
    }
    await page.getByRole('button',{name:'Send money'}).click();
    await page.getByLabel('Amount in rupees').fill('12.50');
    await page.getByRole('button',{name:'Review payment'}).click();
    await page.getByRole('button',{name:'Confirm simulated payment'}).waitFor();
    const detailPage = await context.newPage();
    await detailPage.goto(origin+'/install/',{waitUntil:'domcontentloaded'});
    await detailPage.getByText('Available offline on this browser.').waitFor();
    serveUpdate = true;
    await detailPage.evaluate(async()=>{const registration = await navigator.serviceWorker.ready; await registration.update();});
    await detailPage.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting, undefined, {timeout:60000});
    await detailPage.getByText('Update ready.',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Confirm simulated payment'}).waitFor();
    const waitingCaches = await detailPage.evaluate(()=>caches.keys());
    assert.ok(waitingCaches.includes('foldlane-shell-'+cacheVersion));
    assert.ok(waitingCaches.includes('foldlane-shell-'+nextVersion));
    await page.screenshot({path:path.join(evidence,'install.update-review.png')});
    if (baseline) {
      await page.getByRole('button',{name:'Confirm simulated payment'}).click();
      await page.getByRole('link',{name:'View receipt'}).waitFor();
      assert.equal(await page.locator('.fl-balance').textContent(),'₹435.45');
    }
    let blank = await context.newPage();
    for (const client of context.pages()) { if (client!==blank) await client.close(); }
    let finalCaches = [];
    let lastNavigationError;
    for (let attempt=0; attempt<30; attempt++) {
      try {
        await blank.goto(origin+'/install/',{waitUntil:'domcontentloaded',timeout:5000});
        finalCaches = await blank.evaluate(()=>caches.keys());
      } catch (error) {
        lastNavigationError=String(error);
      }
      if(finalCaches.length===1 && finalCaches.includes('foldlane-shell-'+nextVersion)) break;
      const fresh = await context.newPage();
      await blank.close();
      blank = fresh;
      await new Promise(r=>setTimeout(r,350));
    }
    assert.deepEqual(finalCaches,['foldlane-shell-'+nextVersion],lastNavigationError);
    await context.setOffline(true);
    await blank.goto(origin+'/activity/');
    await blank.getByRole('heading',{name:'Activity'}).waitFor();
    await blank.getByRole('link',{name:/Opening balance/}).waitFor();
    let migrated;
    if (baseline) {
      await blank.goto(origin+originalReceipt);
      await blank.getByRole('article',{name:'Original payment receipt'}).waitFor();
      assert.equal(await blank.locator('.fl-detail-amount').textContent(),'₹52.05');
      await blank.goto(origin+'/');
      await blank.getByRole('heading',{name:'Hello, Kavya.'}).waitFor();
      assert.equal(await blank.locator('.fl-balance').textContent(),'₹435.45');
      assert.equal(await blank.locator('.fl-shell').getAttribute('data-theme'),'dark');
      await blank.locator('.fl-profile').click();
      await blank.getByRole('dialog').getByRole('button',{name:/Demo profile/}).click();
      assert.equal(await blank.getByLabel('Wallet priority').inputValue(),'saving');
      migrated = await blank.evaluate(()=>new Promise((resolve,reject)=>{
        const request=indexedDB.open('foldlane-demo');
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{
          const db=request.result;
          const tx=db.transaction('wallet','readonly');
          const read=tx.objectStore('wallet').get('ledger');
          tx.oncomplete=()=>{db.close();resolve(read.result.version);};
          tx.onabort=()=>{db.close();reject(tx.error);};
        };
      }));
      assert.equal(migrated,expectedSchema);
      if (expectedSchema >= 7) assert.equal(await blank.locator("html").getAttribute("data-foldlane-theme"),"dark");
      await blank.goto(origin+'/recurring/');
      await blank.getByRole('button',{name:'Schedule a payment'}).waitFor();
    }
    await context.setOffline(false);
    if (expectedSchema >= 7) await blank.goto('about:blank');
    return {waitingCaches, finalCaches, reviewPreserved:true, offlineRoute:'/activity/',
      ...(baseline ? {schema:migrated,available:'₹435.45',receipt:'₹52.05',profile:'Kavya',theme:'dark',priority:'saving',
        fixture:'The supplied baseline export was served first, followed by the production candidate.'}
        : {fixture:'Worker bytes match shipped export except the version string on the loopback fixture.'})};
  });
  if (installed && expectedSchema >= 7 && report.checks.at(-1)?.result === 'pass') await check('Updated installed app launches with its saved appearance',async()=>{
    const window=await launchStandalone('install.updated-standalone.png');
    assert.equal(window.theme,'dark');
    assert.equal(window.background,'rgb(23, 40, 32)');
    return window;
  });
} catch (error) {
  process.exitCode = 1; report.fatal = String(error);
} finally {
  if (installed && control) {
    try {await control.send('PWA.uninstall',{manifestId});report.uninstalled = true;}
    catch (error) {report.uninstallError=String(error);process.exitCode=1;}
  }
  await context?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await writeFile(path.join(evidence,'install.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}

