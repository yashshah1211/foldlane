import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('out');
async function walk(directory) {
  const items = await readdir(directory, { withFileTypes: true });
  const groups = await Promise.all(items.map(item => {
    const file = path.join(directory, item.name);
    return item.isDirectory() ? walk(file) : [file];
  }));
  return groups.flat();
}
const files = (await walk(root)).filter(file => !file.endsWith('.map') && path.basename(file) !== 'sw.js').sort();
const digest = createHash('sha256');
const urls = [];
for (const file of files) {
  const url = '/' + path.relative(root, file).split(path.sep).map(encodeURIComponent).join('/');
  digest.update(url).update(await readFile(file));
  urls.push(url.endsWith('/index.html') ? url.slice(0, -10) : url);
}
const template = await readFile('scripts/worker.template.js', 'utf8');
const version = digest.update(template).digest('hex').slice(0, 16);
await writeFile(path.join(root, 'sw.js'), template.replace('__BUILD__', version).replace('/* ASSET_URLS */ []', JSON.stringify(urls)));
console.log('Offline export ' + version + ' contains ' + urls.length + ' local resources.');
