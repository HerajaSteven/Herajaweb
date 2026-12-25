import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import App from './App'
import { initAnalytics } from './lib/analytics'
import './index.css'

/*
 * Before render, so the first pageview is recorded. No-ops entirely unless
 * both Umami variables are set — see src/lib/analytics.ts for why it is off
 * by default rather than opt-out.
 */
initAnalytics()

const container = document.getElementById('root')!

const app = (
  <StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </HelmetProvider>
  </StrictMode>
)

/*
 * Built pages arrive pre-rendered (scripts/prerender.mjs), so React adopts the
 * HTML already on screen rather than replacing it. `vite dev` serves the bare
 * template, which has nothing to adopt.
 *
 * The tree above must stay identical to src/entry-server.tsx, router aside.
 */
if (container.firstElementChild) {
  hydrateRoot(container, app)
} else {
  createRoot(container).render(app)
}
