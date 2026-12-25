import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { join, normalize, extname, sep } from 'path';
import { fileURLToPath } from 'url';

/*
 * Serves dist/ the way Vercel does with this repo's vercel.json: clean URLs
 * (/platform/haos → platform/haos.html), no trailing slash (308 to the bare
 * path), and 404.html with a real 404 for anything else. Redirects are not
 * imitated; check-redirects.mjs covers those.
 *
 * Used by smoke.mjs, and on its own for the rendered content checks:
 *   node scripts/serve-dist.mjs 4390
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

const handler = (req, res) => {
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
};

export function startServer(port) {
  const server = createServer(handler);
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 4390);
  await startServer(port);
  console.log(`serve-dist: http://127.0.0.1:${port}`);
}
