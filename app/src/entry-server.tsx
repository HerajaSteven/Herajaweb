import { StrictMode } from 'react';
import { prerender } from 'react-dom/static';
import { StaticRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import App from './App';

/*
 * Build-time renderer. scripts/prerender.mjs calls this once per route and
 * writes the result into dist/, so every page is served as finished HTML.
 *
 * Why it matters for this site in particular: link previews. WhatsApp,
 * LinkedIn, Slack and X do not run JavaScript, so before this every shared
 * link previewed as the homepage — the one title and description in
 * index.html. The visitor most likely to share a page here is an evaluator
 * forwarding it to a colleague, and the preview is the first thing that
 * colleague sees.
 *
 * `prerender` (not renderToString) because it waits for Suspense: every page
 * is a lazy() chunk, and renderToString would emit the loading fallback.
 *
 * The tree must match src/main.tsx exactly, minus the router, or hydration
 * will not line up.
 */
export async function render(url: string): Promise<{ html: string; errors: string[] }> {
  const errors: string[] = [];

  const { prelude } = await prerender(
    <StrictMode>
      <HelmetProvider>
        <StaticRouter location={url}>
          <App />
        </StaticRouter>
      </HelmetProvider>
    </StrictMode>,
    {
      // An error inside a Suspense boundary does not reject; React renders the
      // fallback and reports it here. Collected so the build can fail on it
      // instead of shipping a page that is only a loading placeholder.
      onError(error) {
        errors.push(error instanceof Error ? (error.stack ?? error.message) : String(error));
      },
    },
  );

  const html = await new Response(prelude).text();
  return { html, errors };
}
