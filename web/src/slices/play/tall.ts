import { useLayoutEffect, type RefObject } from 'react';

const PARTS = ['.ww-head', '.ww-shelf', '.wn-about', '.wp-next', '.wp-skip'];

/** Tells the style sheet how high the words are, what comes from below, and what comes by itself. Somebody can have larger text, in Safari and Firefox even only the text. again: when one of the parts came or went. */
export function useTall(box: RefObject<HTMLElement | null>, low: '' | 'info' | 'eps', again: string) {
  useLayoutEffect(() => {
    const el = box.current!, part = (q: string) => el.querySelector<HTMLElement>(q), high = (q: string) => part(q)?.offsetHeight ?? 0, put = (k: string, v: number) => el.style.setProperty(k, `${Math.ceil(v)}px`);
    const size = () => {
      put('--low-is', high('.ww-head'));
      // What is closed keeps its height until something else opens, or it would jump on its way out
      if (low) {
        // Info can be limited to what the window has, so its text says how high it wants to be
        const up = low === 'info' ? part('.wn-about')?.scrollHeight ?? 0 : high('.ww-shelf');
        put('--up-is', up);
        el.toggleAttribute('data-tight', el.clientHeight - high('.ww-low') - up < 60);
      }
      put('--over-is', high('.wp-next') || high('.wp-skip'));
    };
    const eye = new ResizeObserver(size);
    for (const q of PARTS) { const n = part(q); if (n) eye.observe(n); }
    size();
    return () => eye.disconnect();
  }, [box, low, again]);
}
