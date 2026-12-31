import type { LowName } from './Low';
import type { MenuName } from './Menu';

/** The arrows inside what is open: up and down through a menu, left and right through a row. They only go there. Another sound begins the film again, so nothing is chosen on the way. */
export function steer(box: HTMLElement, panel: MenuName | LowName, key: string) {
  const here = document.activeElement as HTMLElement, by = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1, across = key === 'ArrowLeft' || key === 'ArrowRight';
  const all = (q: string) => [...box.querySelectorAll<HTMLElement>(q)], next = (l: HTMLElement[]) => to(l[l.indexOf(here) + by]);
  const to = (n?: HTMLElement | null) => { n?.focus({ preventScroll: true }); n?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
  if (panel !== 'info' && panel !== 'eps') {
    const rows = all('.wn-menu:not([hidden]) :is(.wp-pick, button.wp-find, .seg, .wp-when)'), i = rows.findIndex((n) => n.contains(here)), row = rows[i];
    if (across) { if (row && row !== here) next([...row.querySelectorAll('button')]); return; }
    const n = rows[i < 0 ? 0 : i + by];
    to(n?.matches('button') ? n : n?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? n?.querySelector('button'));
    return;
  }
  const words = all('.wn-word'), below = all(panel === 'eps' ? '.ww-row button' : '.wn-about button'), up = words.includes(here);
  if (across) next(up ? words : below);
  else if (by < 0 && !up) to(words.find((n) => n.dataset.word === panel));
  else if (by > 0 && up) to(below.find((n) => n.hasAttribute('aria-current')) ?? below[0]);
}
