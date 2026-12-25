// Opens the page in Chrome with a small copy of the lists. CHROME can name another browser that is installed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { known, lists } from './lists.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', json: 'application/json', txt: 'text/plain' };
const installer = Buffer.from('this is an installer');
const hash = createHash('sha256').update(installer).digest('hex');
let built = lists.built;
const data = (path) => {
  if (path === 'data/apps.json') return JSON.stringify({ ...lists, built });
  if (path === 'data/known.txt') return known.join('\n');
  if (path.startsWith('data/files/')) return `${built}\n${path.includes(`/${hash.slice(0, 2)}.`) ? `${hash.slice(2, 26)} 0 26.01\n` : ''}`;
  return null;
};
const server = http.createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
  try {
    const body = data(path) ?? await readFile(root + path);
    response.writeHead(200, { 'content-type': types[path.split('.').pop()] ?? 'application/octet-stream' }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const home = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
try {
  const page = await browser.newPage();
  const problems = [];
  const asked = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  page.on('request', (request) => asked.push(request.url()));
  const says = (text) => page.locator('#result', { hasText: text }).waitFor({ timeout: 10_000 });
  const enter = async (text) => { await page.fill('#text', text); await page.keyboard.press('Enter'); };

  await page.goto(home);
  await page.click('[data-try="7zip.com"]');
  await says("This isn't the listed site of 7-Zip");
  assert.equal(await page.locator('.card .go').getAttribute('href'), 'https://www.7-zip.org/');
  await enter('notepad.plus');
  await says("Don't download from notepad.plus");
  assert.deepEqual(await page.locator('.card a').evaluateAll((links) => links.map((a) => a.href)), ['https://notepad-plus-plus.org/news/help-to-take-down-parasite-site', 'https://notepad-plus-plus.org/']);
  await enter('https://obsproject.com/download');
  await says('obsproject.com is the listed site');
  await enter('KeePass');
  await says('KeePass: keepass.info');
  await enter('python');
  await says('Python: python.org');
  await enter('fire');
  await says('No program is called exactly “fire”');
  await enter('evil.sourceforge.io');
  await says("evil.sourceforge.io itself isn't in the lists");
  await enter('https://www.google.com/url?q=https://7zip.com');
  await says("This isn't the listed site of 7-Zip");
  await enter('<img src=x onerror=alert(1)>');
  await says('No program named “<img src=x onerror=alert(1)>”');

  await page.setInputFiles('#file', { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: installer });
  await says('This is 7-Zip 26.01');
  await page.setInputFiles('#file', { name: 'other.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('other') });
  await says("other.exe isn't in the lists");
  built = '2026-01-02T00:00:00Z'; // updated while the page is open
  await page.setInputFiles('#file', { name: 'setup.exe', mimeType: 'application/octet-stream', buffer: installer });
  await says('This is 7-Zip 26.01');
  await page.locator('#numbers', { hasText: 'January 2, 2026' }).waitFor();

  // Dropping a file anywhere on the page
  const drop = await page.evaluateHandle((bytes) => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(bytes)], 'dropped.exe')); return d; }, [...installer]);
  await enter('KeePass');
  await says('KeePass: keepass.info');
  await page.dispatchEvent('main', 'drop', { dataTransfer: drop });
  await says('This is 7-Zip 26.01');

  // A link to a result
  await page.goto('about:blank');
  await page.goto(`${home}#check=putty.org`);
  await says('If you came for PuTTY, its listed site is chiark.greenend.org.uk');

  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits on a small phone');
  assert.deepEqual(problems, []);
  assert.deepEqual(asked.filter((url) => !url.startsWith(home) && url !== 'about:blank'), [], 'asks no other server');
  assert.ok(asked.every((url) => !/7zip|keepass|putty\.org|setup/i.test(url.split('#')[0])), 'what is entered stays out of requests');
  console.log('The page works in', browser.browserType().name(), browser.version());
} finally {
  await browser.close();
  server.close();
}
