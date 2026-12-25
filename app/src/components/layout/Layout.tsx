import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import Navigation from './Navigation';
import Footer from './Footer';
import ScrollProgress from './ScrollProgress';
import Breadcrumb from './Breadcrumb';
import { generateBreadcrumbs } from '@/config/navigation';

interface LayoutProps {
  children: React.ReactNode;
  showBreadcrumb?: boolean;
}

const SITE_URL = 'https://www.heraja.com';

/** Rendered once per route — reuses the same breadcrumb data Breadcrumb.tsx already computes for the visible UI. */
function StructuredData({ pathname, includeBreadcrumb }: { pathname: string; includeBreadcrumb: boolean }) {
  const crumbs = generateBreadcrumbs(pathname);

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Heraja',
    url: SITE_URL,
    logo: `${SITE_URL}/assets/heraja-logo.png`,
  };

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Heraja',
    url: SITE_URL,
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.label,
      item: `${SITE_URL}${crumb.href}`,
    })),
  };

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(organizationSchema)}</script>
      <script type="application/ld+json">{JSON.stringify(websiteSchema)}</script>
      {includeBreadcrumb && crumbs.length > 1 && <script type="application/ld+json">{JSON.stringify(breadcrumbSchema)}</script>}
    </Helmet>
  );
}

/*
 * Navigation state that outlives any one page. Every page renders its own
 * Layout, so a Layout mounts once per navigation and cannot remember the
 * previous page itself.
 */
const scrollPositions = new Map<string, number>();
let lastLocationKey: string | null = null;

export default function Layout({ children, showBreadcrumb = true }: LayoutProps) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const mainRef = useRef<HTMLElement>(null);

  /*
   * Remember how far down this page the visitor got, so Back can return them
   * there. Ignored once this page's <main> has left the document: the swap to
   * the next page fires a scroll event of its own, and recording that would
   * overwrite the real position with wherever the new page clamped it.
   */
  useEffect(() => {
    const key = location.key;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (mainRef.current?.isConnected) scrollPositions.set(key, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [location.key]);

  /*
   * After an in-site navigation:
   *   · Back/Forward returns to the remembered position; a new link starts at
   *     the top.
   *   · Focus moves to the new page's heading. Otherwise a screen reader stays
   *     silent on a link whose page has been replaced underneath it, and a
   *     keyboard user's next Tab starts from wherever the old page left off.
   *
   * Neither happens on the first page load, where the browser's own scroll
   * and focus behaviour is already right.
   */
  useEffect(() => {
    const key = location.key;
    if (lastLocationKey === null || lastLocationKey === key) {
      lastLocationKey = key;
      return;
    }
    lastLocationKey = key;

    const saved = navigationType === 'POP' ? scrollPositions.get(key) : undefined;
    // 'instant' overrides the page-wide scroll-behavior: smooth, which would
    // otherwise animate the new page scrolling up from the old position.
    window.scrollTo({ top: saved ?? 0, behavior: 'instant' });
    if (saved !== undefined) return;

    const main = mainRef.current;
    const target = main?.querySelector<HTMLElement>('h1') ?? main;
    if (!target) return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }, [location.key, navigationType]);

  return (
    <div className="min-h-screen flex flex-col">
      <StructuredData pathname={location.pathname} includeBreadcrumb={showBreadcrumb} />
      <ScrollProgress />
      <Navigation />
      <div className="flex-1 flex flex-col pt-20">
        {showBreadcrumb && <Breadcrumb />}
        <main ref={mainRef} id="main-content" tabIndex={-1} className="flex-1 focus:outline-none" role="main">
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}
