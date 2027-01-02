/* The trailer, as far as it needs no screen: what YouTube's player says, what comes after it, what its web view may open, and how large it gets. The same words and cases as web/src/slices/catalogue/Trailer.tsx.
   YouTube's own rules are at developers.google.com/youtube/terms/required-minimum-functionality. */

/** The address with more privacy, as in the browser. Nothing is asked of it before somebody presses Trailer. */
export const HOST = 'https://www.youtube-nocookie.com';
/** So long it may stay silent. Then there is no way to it. */
export const WAIT = 12_000;

export type Is = 'load' | 'play' | 'gone' | 'off';
export type Said = 'plays' | 'refused' | 'silent' | 'over';
/** at: which of the trailers has its turn. */
export interface Turn { at: number; is: Is }

/** What comes next. When one trailer isn't allowed here, the next one gets its turn. Null: it is over, and closes. */
export function after(t: Turn, said: Said, all: number): Turn | null {
  if (said === 'over') return null;
  if (said === 'refused') return t.at + 1 < all ? { at: t.at + 1, is: 'load' } : { ...t, is: 'gone' };
  return { ...t, is: said === 'plays' ? 'play' : 'off' };
}

// ---------- The page in the web view ----------

/** Who asks: YouTube wants the app's own id as an address, in small letters. Without it, it answers with error 153. */
export const whoOf = (id: string | null) => `https://${(id ?? 'com.unhingged.movo').toLowerCase()}`;

export function address(key: string, who: string, /** Its own button for full screen. A phone has movo's instead */ whole: boolean): string {
  const from = encodeURIComponent(who);
  return `${HOST}/embed/${encodeURIComponent(key)}?autoplay=1&playsinline=1&enablejsapi=1&origin=${from}${whole ? '' : '&fs=0'}`;
}

/**
 * The messages of YouTube's own script for pages, without that script, because movo runs no code of others. The page only holds the player, hands on what it says and tells it to stop.
 * It stops by itself as soon as nobody can see it: Android lets a web page play on in the background.
 */
export const SCRIPT = `(function () {
  var host = '${HOST}', film = document.getElementById('film'), heard = false, knock, soon, dark = 0;
  /* It greets first and refuses a moment later. If it knows already that it won't play, that moment is waited for, and its error is never seen */
  function plays() { clearTimeout(soon); say({ is: 'plays' }); }
  function say(what) { window.ReactNativeWebView.postMessage(JSON.stringify(what)); }
  function ask(what) { what.id = 1; what.channel = 'widget'; if (film.contentWindow) film.contentWindow.postMessage(JSON.stringify(what), host); }
  /* The film is drawn in its new size a moment after the page got that. So it is black while a turn begins and comes back during it. The page does this, because the app stands still while the phone turns */
  function light() { clearTimeout(dark); dark = 0; film.style.transition = 'opacity 200ms'; film.style.opacity = 1; }
  window.movoTurns = function () { film.style.transition = 'opacity 90ms'; film.style.opacity = 0; clearTimeout(dark); dark = setTimeout(light, 900); };
  window.addEventListener('resize', function () { if (dark) light(); });
  window.movoStops = function () { ask({ event: 'command', func: 'pauseVideo', args: [] }); };
  window.addEventListener('message', function (e) {
    if (e.origin !== host || e.source !== film.contentWindow || typeof e.data !== 'string') return;
    var said; try { said = JSON.parse(e.data); } catch (x) { return; }
    if (!said || typeof said !== 'object') return;
    if (!heard) { heard = true; clearInterval(knock); ask({ event: 'command', func: 'addEventListener', args: ['onError'] }); ask({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }); var about = said.info && said.info.videoData; if (about && about.isPlayable === false) soon = setTimeout(plays, 600); else plays(); }
    if (said.event === 'onError') clearTimeout(soon), say({ is: 'refused', why: said.info });
    if (said.event === 'onStateChange' && said.info === 0) say({ is: 'over' });
  });
  film.addEventListener('load', function () { clearInterval(knock); if (heard) return; ask({ event: 'listening' }); knock = setInterval(function () { ask({ event: 'listening' }); }, 250); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) window.movoStops(); });
})();`;
/** For the web view, to stop it from outside. */
export const STOP = 'window.movoStops && window.movoStops(); true;', TURNS = 'window.movoTurns && window.movoTurns(); true;';

const safe = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The first rule in it lets the page hold YouTube's player and nothing else, no picture and no script either. */
export function pageOf({ key, name, who, whole }: { key: string; name: string; who: string; whole: boolean }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${HOST}; script-src 'nonce-movo'; style-src 'nonce-movo'"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"><meta name="referrer" content="strict-origin-when-cross-origin"><title>Trailer of ${safe(name)}</title><style nonce="movo">html,body{margin:0;height:100%;overflow:hidden;background:#000}iframe{display:block;width:100%;height:100%;border:0}</style></head><body><iframe id="film" title="Trailer of ${safe(name)}" src="${safe(address(key, who, whole))}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media${whole ? '; fullscreen' : ''}"${whole ? ' allowfullscreen' : ''}></iframe><script nonce="movo">${SCRIPT}</script></body></html>`;
}

/** What the page said. Other pages in the web view could write here too, so only what is known counts. */
export function heard(data: unknown): Said | null {
  if (typeof data !== 'string' || data.length > 400) return null;
  try { const { is } = JSON.parse(data) as { is?: unknown }; return is === 'plays' || is === 'refused' || is === 'over' ? is : null; } catch { return null; }
}

// ---------- Where it may go ----------

/** A link that somebody pressed in the player, as an address for the browser or YouTube's own app. Null: nothing that movo opens. */
export function leads(url: string): string | null {
  if (url.length > 4000) return null;
  if (/^https:\/\/[a-z0-9.-]+(?:[/?#:]|$)/i.test(url)) return url;
  // Android gets links that name an app. The address in it is the same
  const app = /^intent:\/\/((?:www\.|m\.)?youtube\.com\/[^#]*)#Intent;/i.exec(url);
  if (app) return `https://${app[1]}`;
  const film = /^(?:vnd\.)?youtube:(?:\/\/)?(?:(?:www\.)?youtube\.com\/)?(?:watch\?v=)?([\w-]{6,20})(?:[?&]|$)/i.exec(url);
  return film ? `https://www.youtube.com/watch?v=${film[1]}` : null;
}

/**
 * Whether the web view may open it. The page itself, once, and whatever YouTube's player needs inside its own frame: what isn't the player can't get there, the rule in the page sees to that.
 * Anything that wants the place of the page is a link somebody pressed, and opens outside. An iPhone says which of both it is, Android only asks about the second.
 */
export function ways({ url, isTopFrame }: { url: string; isTopFrame?: boolean }, who: string): { load: boolean; out: string | null } {
  if (url === 'about:blank' || url === who || url === `${who}/`) return { load: true, out: null };
  if (isTopFrame === false && /^(?:https:|about:|blob:|data:)/i.test(url)) return { load: true, out: null };
  return { load: false, out: leads(url) };
}

// ---------- How large it gets ----------

export interface Size { width: number; height: number }
const wide = (width: number): Size => ({ width: Math.floor(width), height: Math.floor((width * 9) / 16) });
/** YouTube wants at least 200 by 200. A picture that is lower than that gets black above and below it. */
const LEAST = 200;
const atLeast = (s: Size): Size => ({ width: Math.max(LEAST, s.width), height: Math.max(LEAST, s.height) });

/** Standing: as wide as the phone. */
export const upright = (width: number): Size => atLeast(wide(width));
/** Beside its words and buttons, on a phone that lies down. beside: how much they need. */
export const lying = (width: number, height: number, beside: number): Size => atLeast(wide(Math.min((height * 16) / 9, width - beside)));
/** On a tablet: as large as the place lets it be. under: how high the words below it are. */
export const large = (width: number, height: number, under: number): Size => atLeast(wide(Math.min(width, ((height - under) * 16) / 9)));
/** "Done" is so wide, and stands so far from the edge. */
export const DONE = { width: 66, height: 48, edge: 6, top: 20 } as const;
/** All of the screen. In the middle, unless "Done" would lie on it: nothing of movo's may. Then it moves over, and only when that isn't enough it gets smaller. */
export function filling(width: number, height: number): Size & { left: number; top: number } {
  if (height > width) { const s = atLeast(wide(width)); return { ...s, left: 0, top: Math.round((height - s.height) / 2) }; }
  const free = width - DONE.width - 2 * DONE.edge, s = atLeast(wide(Math.min((height * 16) / 9, free)));
  return { ...s, left: Math.max(0, Math.min(Math.round((width - s.width) / 2), Math.floor(free - s.width))), top: Math.round((height - s.height) / 2) };
}
