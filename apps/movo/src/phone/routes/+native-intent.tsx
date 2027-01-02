import { keepInvite } from '@/api/invite-link';
import { keepTvLink, readTvLink } from '@/api/tv-link';

/**
 * Links that open the app. movo://join?link=<the whole link of an invite>, from the page that an invite opens in the browser, and movo://tv/4K7M2P from the
 * picture on a TV. A plain http link into a home can't open an app, so the pages of movo offer these.
 * An invite waits until the saved sign-in was read (phone/door/invited.ts).
 * A TV waits until somebody is signed in: the link is only remembered here, and the tabs open its sheet (phone/door/tv.ts). Null leaves the app where it is.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    const url = new URL(path, 'movo://app'), parts = [url.host, ...url.pathname.split('/')].filter((p) => p && p !== 'app');
    if (parts[0] === 'join') { keepInvite(url.searchParams.get('link') ?? ''); return initial ? '/' : null; }
    const tv = readTvLink(path) ?? (parts[0] === 'tv' ? { code: '', base: null } : null); // One that can't be read still opens the sheet, to type the code
    if (tv) { keepTvLink(tv); return initial ? '/' : null; }
    if (parts[0] === 'test') return '/'; // what is in it, src/api/lent.ts reads, and only while building
    return path;
  } catch { return '/'; }
}
