# heraja.com

The Heraja Agro Technologies corporate site: React 19, Vite, Tailwind, deployed on Vercel as static files.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Local server on port 3000 (client-rendered, no pre-render) |
| `npm run build` | The production build Vercel runs (below) |
| `npm run lint` | ESLint |
| `npm run check:content` / `check:tone` | Copy checks |

## How a build works

1. **prebuild**
   - `fetch-site-content` pulls admin-managed content from HAOS into `src/content/site-content.json`. If `SITE_CONTENT_URL` is unset or HAOS is down, it keeps the committed copy.
   - `optimize-images` writes WebP copies of the product screenshots. These are generated, not committed.
   - It then generates the sitemap and checks links and redirects.
2. `tsc -b`, then `vite build`: the browser bundle goes into `dist/`.
3. `vite build --ssr src/entry-server.tsx`: the renderer goes into `dist-ssr/`.
4. **`scripts/prerender.mjs`**
   - Renders every route in `src/App.tsx` to `dist/<route>.html`, with that page's own title, description, canonical and social tags in `<head>`.
   - Writes `dist/404.html`, which Vercel serves with a real 404.
   - The build fails if a page has missing or duplicated tags, or shows the loading placeholder.

The browser then hydrates the pre-rendered HTML. `src/main.tsx` and `src/entry-server.tsx` must render the same tree.

## Rules worth knowing

- Page metadata comes only from `<Seo>`. Don't add SEO tags to `index.html`; the build rejects them.
- Routes are listed once, in `src/App.tsx`. The sitemap, link checks and pre-render all read that list.
- `/company/leadership` is published only once leadership is entered in the HAOS admin. Until then it is a real 404.

## CI

`.github/workflows/ci.yml` runs on every pull request:
- lint
- the full build
- the copy checks
- a headless-browser smoke test (`scripts/smoke.mjs`) that loads every page and fails on any console or hydration error

The smoke test also checks focus after navigation, scroll restoration on Back, and the keyboard dropdowns.
