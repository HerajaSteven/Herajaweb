import { useEffect, useRef } from 'react';

/*
 * Reading progress along the top edge.
 *
 * Drawn with transform: scaleX on a full-width bar, written straight to the
 * element once per frame. It used to hold the percentage in React state and
 * set `width`, which re-rendered the component and re-laid-out the bar on
 * every scroll event — the most frequent event on the page.
 */
export default function ScrollProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;

    const draw = () => {
      const bar = barRef.current;
      if (!bar) return;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
      bar.style.transform = `scaleX(${progress})`;
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };

    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return (
    <div
      ref={barRef}
      className="fixed top-0 left-0 w-full h-[2px] bg-brand-secondary z-[100] origin-left"
      style={{ transform: 'scaleX(0)' }}
      aria-hidden="true"
    />
  );
}
