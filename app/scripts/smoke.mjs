import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, normalize, extname, sep } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

/*
 * Loads the built site in a real browser. Run in CI after `npm run build`;
 * playwright is installed there on demand rather than kept in package.json,
 * so the deploy build never downloads a browser.
 *
 * It catches what no static check can:
 *   · hydration mismatches — React reports them as errors, and any console
 *     error fails the run
 *   · duplicate <head> tags after React takes over the pre-rendered page
 *   · the navigation behaviour in Layout and Navigation (focus, scroll
 *     restoration, keyboard dropdowns)
 *
 * The server imitates Vercel as configured in vercel.json: clean URLs, no
 * trailing slash, and 404.html with a real 404 for anything else.
 */

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
  '.pdf': 'application/pdf',
};

function resolveFile(pathname) {
  const clean = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  const candidates = pathname === '/' ? ['index.html'] : [clean, `${clean}.html`];
  for (const candidate of candidates) {
    const file = join(DIST, candidate);
    if (!file.startsWith(DIST + sep)) return null;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

const server = createServer((req, res) => {
  const { pathname, search } = new URL(req.url, 'http://localhost');
  if (pathname.length > 1 && pathname.endsWith('/')) {
    res.writeHead(308, { Location: pathname.slice(0, -1) + search }).end();
    return;
  }
  const file = resolveFile(pathname);
  const status = file ? 200 : 404;
  const body = readFileSync(file ?? join(DIST, '404.html'));
  res.writeHead(status, { 'Content-Type': TYPES[extname(file ?? '.html')] ?? 'application/octet-stream' });
  res.end(body);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

const sitemap = readFileSync(join(DIST, 'sitemap.xml'), 'utf-8');
const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);

const problems = [];
const fail = (message) => problems.push(message);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

/** A page that records every console error and uncaught exception. */
async function openPage() {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return { page, errors };
}

/** Lets lazy chunks load and React finish hydrating. */
async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
}

async function headCounts(page) {
  return page.evaluate(() => ({
    titles: document.querySelectorAll('title').length,
    title: document.title,
    descriptions: document.querySelectorAll('meta[name="description"]').length,
    canonicals: [...document.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute('href')),
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
  }));
}

// ── Every page: loads, hydrates cleanly, one set of head tags ─────────────
for (const route of [...routes, '/this-page-does-not-exist']) {
  const isMissing = route === '/this-page-does-not-exist';
  const { page, errors } = await openPage();
  const response = await page.goto(BASE + route);
  await settle(page);

  const expectedStatus = isMissing ? 404 : 200;
  if (response?.status() !== expectedStatus) fail(`${route}: HTTP ${response?.status()}, expected ${expectedStatus}`);
  for (const error of errors) fail(`${route}: console error — ${error}`);

  const head = await headCounts(page);
  if (head.titles !== 1) fail(`${route}: ${head.titles} <title> elements after hydration`);
  if (!head.title.endsWith('| Heraja')) fail(`${route}: unexpected title "${head.title}"`);
  if (head.descriptions !== 1) fail(`${route}: ${head.descriptions} meta descriptions after hydration`);
  if (isMissing) {
    if (head.canonicals.length) fail(`${route}: the 404 declares a canonical`);
    if (head.robots !== 'noindex') fail(`${route}: the 404 is not noindex`);
  } else if (head.canonicals.length !== 1 || head.canonicals[0] !== `https://www.heraja.com${route}`) {
    fail(`${route}: canonicals after hydration are ${JSON.stringify(head.canonicals)}`);
  }

  await page.close();
}

// ── Trailing slash redirects to the canonical form ─────────────────────────
{
  const { page } = await openPage();
  await page.goto(`${BASE}/platform/`);
  if (new URL(page.url()).pathname !== '/platform') fail(`/platform/ ended at ${page.url()}, expected /platform`);
  await page.close();
}

// ── Navigation: focus moves to the new heading; Back restores scroll ──────
{
  const { page, errors } = await openPage();
  await page.goto(`${BASE}/`);
  await settle(page);

  await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'instant' }));
  await page.waitForTimeout(200);
  const scrolledTo = await page.evaluate(() => window.scrollY);

  await page.locator('nav[aria-label="Primary navigation"] a[href="/platform"]').first().click();
  await page.waitForURL(`${BASE}/platform`);
  await settle(page);

  const afterPush = await page.evaluate(() => ({
    y: window.scrollY,
    focused: document.activeElement?.tagName,
    inMain: Boolean(document.activeElement?.closest('#main-content')),
  }));
  if (afterPush.y !== 0) fail(`link navigation: landed at scrollY ${afterPush.y}, expected 0`);
  if (afterPush.focused !== 'H1' || !afterPush.inMain) {
    fail(`link navigation: focus is on ${afterPush.focused}, expected the page's h1`);
  }

  await page.goBack();
  await page.waitForURL(`${BASE}/`);
  await settle(page);
  const afterBack = await page.evaluate(() => window.scrollY);
  if (Math.abs(afterBack - scrolledTo) > 40) fail(`Back: returned to scrollY ${afterBack}, expected about ${scrolledTo}`);

  for (const error of errors) fail(`navigation: console error — ${error}`);
  await page.close();
}

// ── Keyboard can open and close a dropdown ─────────────────────────────────
{
  const { page, errors } = await openPage();
  await page.goto(`${BASE}/`);
  await settle(page);

  const trigger = page.locator('button[aria-controls^="nav-menu-"]').first();
  if ((await trigger.count()) === 0) {
    fail('dropdown: no menu button in the desktop navigation');
  } else {
    const panelId = await trigger.getAttribute('aria-controls');
    await trigger.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    if ((await trigger.getAttribute('aria-expanded')) !== 'true') fail('dropdown: Enter did not open it');
    if (!(await page.locator(`#${panelId}`).isVisible())) fail('dropdown: panel not visible after Enter');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    if ((await trigger.getAttribute('aria-expanded')) !== 'false') fail('dropdown: Escape did not close it');
    const focusBack = await page.evaluate((id) => document.activeElement?.getAttribute('aria-controls') === id, panelId);
    if (!focusBack) fail('dropdown: Escape did not return focus to its button');
  }

  for (const error of errors) fail(`dropdown: console error — ${error}`);
  await page.close();
}

await browser.close();
server.close();

if (problems.length) {
  console.error(`smoke: ${problems.length} problem(s):\n  · ${problems.join('\n  · ')}`);
  process.exit(1);
}
console.log(`smoke: ${routes.length} pages and the 404 load and hydrate cleanly; navigation checks pass.`);
