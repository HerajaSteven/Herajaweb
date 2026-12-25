import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { readRoutes } from './routes.mjs';

/*
 * Writes every route as finished HTML, after `vite build` (the client bundle)
 * and `vite build --ssr src/entry-server.tsx` (the renderer).
 *
 *   /                    → dist/index.html
 *   /platform/haos       → dist/platform/haos.html   (served at /platform/haos
 *                                                     by cleanUrls in vercel.json)
 *   anything unmatched   → dist/404.html             (served with a real 404)
 *
 * Each page's <title>, description, canonical and social tags come from its
 * <Seo>. React renders those inline; this lifts them into <head>, where link
 * previews and crawlers read them.
 *
 * Every check below fails the build rather than warning. The output is the
 * site, and a page that silently went out as a loading placeholder, or with
 * the wrong canonical, is the kind of fault nobody notices for months.
 */

// The React production build: the one the browser bundle uses, so the markup
// hydrates against the same code. Must be set before the renderer is loaded.
process.env.NODE_ENV = 'production';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const SITE_URL = 'https://www.heraja.com';
const ROOT_DIV = '<div id="root"></div>';
/** From RouteFallback in App.tsx: its presence means a page never resolved. */
const FALLBACK_TEXT = 'Loading page…';
/** Any path no route matches; renders NotFound exactly as an unknown URL would. */
const NOT_FOUND_PROBE = '/__prerender-not-found__';

const problems = [];
const fail = (message) => problems.push(message);

const template = readFileSync(join(DIST, 'index.html'), 'utf-8');
if (!template.includes(ROOT_DIV)) {
  console.error(`prerender: dist/index.html has no empty ${ROOT_DIV} — run vite build first.`);
  process.exit(1);
}
// Comments stripped first: index.html explains, in a comment, why it has none.
if (/<title>|rel="canonical"|property="og:/.test(template.replace(/<!--[\s\S]*?-->/g, ''))) {
  console.error('prerender: index.html carries its own SEO tags. Remove them; <Seo> is the only source.');
  process.exit(1);
}

const { render } = await import(pathToFileURL(join(ROOT, 'dist-ssr', 'entry-server.js')).href);

/*
 * The tags React hoists to <head>: <title>, <meta> and <link>. Microdata is
 * excluded — Breadcrumb renders <meta itemprop="position"> inside its list
 * items, and that belongs exactly where it is.
 */
const HEAD_TAG = /<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>/g;

function splitHead(html) {
  const head = [];
  const body = html.replace(HEAD_TAG, (tag) => {
    if (/\bitemprop=/i.test(tag)) return tag;
    head.push(tag);
    return '';
  });
  return { head, body };
}

const count = (tags, pattern) => tags.filter((t) => pattern.test(t)).length;

async function build(url) {
  const { html, errors } = await render(url);
  for (const error of errors) fail(`${url}: render error\n${error}`);

  const { head, body } = splitHead(html);
  const noindex = count(head, /<meta[^>]+name="robots"[^>]+noindex/) > 0;
  // Replacer functions, not strings: a string replacement treats $& and $'
  // in the page text as patterns, and this site's copy can contain a "$".
  const page = template
    .replace('</head>', () => `  ${head.join('\n    ')}\n  </head>`)
    .replace(ROOT_DIV, () => `<div id="root">${body}</div>`);

  return { head, body, noindex, page };
}

function check(url, { head, body, noindex }) {
  if (count(head, /^<title>/) !== 1) fail(`${url}: expected one <title>, found ${count(head, /^<title>/)}`);
  if (count(head, /name="description"/) !== 1) fail(`${url}: expected one meta description`);
  if (body.includes(FALLBACK_TEXT)) fail(`${url}: rendered the loading fallback, not the page`);
  if (body.length < 2000) fail(`${url}: suspiciously short body (${body.length} characters)`);

  const canonicals = head.filter((t) => /rel="canonical"/.test(t));
  if (noindex) {
    if (canonicals.length) fail(`${url}: a noindex page must not declare a canonical`);
    return;
  }
  const expected = `${SITE_URL}${url}`;
  if (canonicals.length !== 1) {
    fail(`${url}: expected one canonical, found ${canonicals.length}`);
  } else if (!canonicals[0].includes(`href="${expected}"`)) {
    fail(`${url}: canonical is ${canonicals[0]}, expected ${expected}`);
  }
}

function outputPath(url) {
  return url === '/' ? join(DIST, 'index.html') : join(DIST, `${url.slice(1)}.html`);
}

const routes = readRoutes(new URL('../src/App.tsx', import.meta.url));
const sitemap = readFileSync(join(DIST, 'sitemap.xml'), 'utf-8');
const advertised = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname));

const written = [];
const withheld = [];

for (const url of routes) {
  const result = await build(url);
  check(url, result);

  /*
   * A route that renders the 404 is withheld — today that is
   * /company/leadership while no leadership is entered in the admin. Writing
   * it would serve "Page not found" with a 200. Leaving it out means it gets
   * the real 404 below, which is what generate-sitemap.mjs already assumes.
   */
  if (result.noindex) {
    if (advertised.has(url)) fail(`${url}: renders the 404 but is listed in the sitemap`);
    withheld.push(url);
    continue;
  }

  const file = outputPath(url);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, result.page);
  written.push(url);
}

const notFound = await build(NOT_FOUND_PROBE);
check('404', notFound);
if (!notFound.noindex) fail('404: the not-found page must be noindex');
writeFileSync(join(DIST, '404.html'), notFound.page);

for (const url of advertised) {
  if (!existsSync(outputPath(url))) fail(`${url}: in the sitemap but no page was written`);
}

if (problems.length) {
  console.error(`prerender: ${problems.length} problem(s):\n  · ${problems.join('\n  · ')}`);
  process.exit(1);
}

console.log(
  `prerender: wrote ${written.length} page(s) and 404.html` +
    (withheld.length ? `; withheld ${withheld.join(', ')} (renders the 404)` : '') +
    '.',
);
