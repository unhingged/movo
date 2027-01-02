import { router } from 'expo-router';
import { openPage } from '../go';
import { places } from '../stage/among';
import { goOn, playing, stop } from './now';
import { whereOpen, type Page } from './open';

/** What is used of a page of the Stack */
interface Nav { getState: () => { routes: Route[] }; addListener: (on: 'transitionStart', does: (e: { data?: { closing?: boolean } }) => void) => () => void }
interface Route { key: string; name: string; params?: { id?: string } }
const all = () => places.all.map((p) => ({ nav: p.navigation as Nav, route: p.route as Route, host: p.host })), about = (r: Route) => (r.name === 'title/[id]' ? r.params?.id ?? null : null);

/** All pages that are open, the one somebody sees last, each with what lies over it. */
function pages(): (Page & { key: string; widen?: () => void })[] {
  return (all()[0]?.nav.getState().routes ?? []).map((r) => {
    const top = all().find((p) => p.route.key === r.key)?.host.top(), card = top?.shows?.();
    return top ? { key: r.key, title: card?.id ?? top.id, card: !card?.wide, widen: card?.widen } : { key: r.key, title: about(r), card: false };
  });
}
/** So much of a page is there this long after it has begun to come. The film fades for about as long again, so nobody sees what was there before. */
const MOST = 200;
/** Does it once that page is there for the most part. It may have to be made first, and how long that takes nobody knows. But nothing waits longer than a second and a half. */
function onceThere(is: (r: Route) => boolean, does: () => void) {
  const stops: (() => void)[] = [], end = (ms: number) => { clearTimeout(late); stops.splice(0).forEach((f) => f()); setTimeout(does, ms); }, late = setTimeout(() => end(0), 1500);
  let nav: Nav | undefined;
  const look = () => { if (nav) return; nav = all().find((p) => is(p.route))?.nav; if (nav) stops.push(nav.addListener('transitionStart', (e) => { if (!e.data?.closing) end(MOST); })); };
  stops.push(places.hear(look));
  look();
}
/**
 * From an episode to the page of its series. The film is left as with Back, so its place is kept. If that page is open already somebody gets to that one, and not to a second one over it.
 * It comes up under the film, and only then the film goes: otherwise the page before it would be seen for a moment. True: so the film is still there.
 */
export function toSeries(id: string): boolean {
  const open = pages(), at = whereOpen(id, open), film = playing(), goes = () => { if (playing() === film) stop(); };
  // Right behind the film already: then the choice goes back to where it was, as always
  if (at && !at.back && !at.card) { stop(); return false; }
  goOn();
  if (!at) { onceThere((r) => about(r) === id, goes); openPage(id); return true; }
  const to = open[open.length - 1 - at.back]!;
  if (at.back) { onceThere((r) => r.key === to.key, goes); router.dismiss(at.back); } else setTimeout(goes, MOST);
  if (at.card) to.widen?.();
  return true;
}
