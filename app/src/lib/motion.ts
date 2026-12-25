/**
 * Props for an element that fades in as the page appears.
 *
 * Spread onto a motion element: `<motion.h1 {...enter(0.2, 0.6)}>`.
 *
 * The fade is a CSS animation (`[data-enter]` in index.css), not a Framer
 * Motion `initial`/`animate` pair. That used to be the pattern here, and it
 * rendered every hero at opacity 0 until JavaScript had downloaded and run.
 * Pages are pre-rendered, so the heading was in the HTML, but nobody could
 * see it: on a slow connection the most important line on the page stayed
 * blank for seconds, and without JavaScript it never appeared at all.
 *
 * CSS starts the animation at first paint, with or without JavaScript, and
 * because hydration keeps the existing DOM it does not replay. On an in-site
 * navigation the new page's elements are inserted fresh, so it plays then
 * too. prefers-reduced-motion turns it off (index.css).
 *
 * `initial: false` stops Framer Motion from writing its own starting style.
 */
export function enter(delay = 0, duration = 0.5, variant: 'up' | 'scale' = 'up') {
  return {
    initial: false as const,
    'data-enter': variant,
    style: { animationDelay: `${delay}s`, animationDuration: `${duration}s` },
  };
}
