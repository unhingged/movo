import { ICONS } from '../../kit/icons';

/** The card that was answered leaves with a tick, and the next one comes forward. A skipped one goes to the back. Only a picture of it moves: the page has the next question already. */
export function leave(how: 'yes' | 'skip', pressed?: Element | null) {
  const app = document.getElementById('movo'), card = pressed ?? document.querySelector('.as-card.n0'), pic = card?.querySelector('.poster') ?? card;
  if (!app || !pic) return;
  const less = document.documentElement.dataset.motion !== 'on', b = app.getBoundingClientRect(), r = pic.getBoundingClientRect(), n = document.createElement('div'), over = document.createElement('div');
  n.className = `as-gone ${how}`;
  // Only what moves over the page: for the rest of the movement nothing came or went
  over.className = 'mo-fx mo-over';
  over.setAttribute('aria-hidden', 'true');
  n.append(pic.cloneNode(true));
  if (how === 'yes') { const tick = document.createElement('i'); tick.innerHTML = `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS.check}</svg>`; n.append(tick); }
  Object.assign(n.style, { left: `${r.left - b.left}px`, top: `${r.top - b.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  over.append(n);
  app.append(over);
  const move: Keyframe[] = less ? [{ opacity: 1 }, { opacity: 0 }] : how === 'yes' ? [{ opacity: 1, translate: '0 0', rotate: '0deg' }, { opacity: 1, translate: '0 -6px', rotate: '0deg', offset: 0.3 }, { opacity: 0, translate: '-56px -26px', rotate: '-6deg' }] : [{ opacity: 1, translate: '0 0', scale: 1 }, { opacity: 0, translate: '46px 0', scale: 0.86 }];
  const a = n.animate(move, { duration: less ? 140 : how === 'yes' ? 380 : 240, easing: 'cubic-bezier(.3, .7, .3, 1)', fill: 'both' }), off = () => over.remove();
  a.finished.then(off, off);
}
