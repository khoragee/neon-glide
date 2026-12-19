// Renders the four fixed screenshot scenes (?shot=1..4) in headless Chromium and saves them as JPEGs
// under screenshots/ (1280x720, each kept under the gate's 256 KiB cap). Needs Playwright.
//   node tools/takeScreenshots.mjs
import { createServer } from 'node:http';
import { readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const gameDir = join(root, 'game');
const SHOTS = [
  ['01-cover.jpg', 1],
  ['02-runway.jpg', 2],
  ['03-storm.jpg', 3],
  ['04-results.jpg', 4],
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const MAX_BYTES = 256 * 1024;

function serveGame() {
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(join(gameDir, path));
    if (!file.startsWith(gameDir) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, () => ok(server)));
}

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const server = await serveGame();
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page error:', e.message));
mkdirSync(join(root, 'screenshots'), { recursive: true });
for (const [name, id] of SHOTS) {
  await page.goto(`http://localhost:${port}/index.html?shot=${id}`);
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 120000 });
  await page.waitForTimeout(250);
  let quality = 90;
  let jpg = await page.screenshot({ type: 'jpeg', quality });
  while (jpg.length > MAX_BYTES && quality > 40) {
    quality -= 6;
    jpg = await page.screenshot({ type: 'jpeg', quality });
  }
  writeFileSync(join(root, 'screenshots', name), jpg);
  console.log(`${name}: ${jpg.length} bytes at quality ${quality}`);
}
await browser.close();
server.close();
