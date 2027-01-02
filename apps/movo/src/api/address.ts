/** Where movo is, from what somebody typed, pasted or scanned. */
export interface Place {
  /** "http://192.168.1.20:6686", without a slash at the end */
  base: string;
  /** The secret behind the # of /join/K7M4#…, when it was the link of an invite. The four characters alone open nothing */
  invite: string | null;
  /** The six characters behind /tv/, when it was the picture on a TV */
  tv: string | null;
}

const PORT = 6686;

/** Addresses that only exist in a home or in a private network. Only these may be asked without https: a password never crosses the internet in the open. */
export function atHome(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h === '::1' || !h.includes('.') && !h.includes(':') || /\.(local|lan|home|internal|home\.arpa)$/.test(h)) return true;
  if (/^f[cd][0-9a-f]{2}:|^fe[89ab][0-9a-f]:/.test(h)) return true;
  const n = h.split('.').map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false;
  const [a, b] = n as [number, number, number, number];
  // The last one is what Tailscale gives out, and that is encrypted already
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128);
}

/** Whether an address only works at home or through a VPN. A name of Tailscale too: without its app it isn't even found. */
export const near = (base: string | null) => { try { const { hostname } = new URL(base ?? ''); return atHome(hostname) || /\.ts\.net$/i.test(hostname); } catch { return false; } };

export class AddressProblem extends Error {}

export function read(typed: string): Place {
  const text = typed.trim();
  if (!text) throw new AddressProblem('Type the address of movo.');
  const said = /^https?:\/\//i.test(text), first = text.replace(/^https?:\/\//i, ''), host = first.split(/[/?#]/)[0]!.replace(/:\d+$/, '');
  if (!host || /[\s@]/.test(host) || /^[a-z][a-z0-9+.-]*:\/\//i.test(first)) throw new AddressProblem("This doesn't look like an address. It looks like 192.168.1.20:6686.");
  let url: URL;
  try { url = new URL(said ? text : `${atHome(host) ? 'http' : 'https'}://${first}`); } catch { throw new AddressProblem("This doesn't look like an address. It looks like 192.168.1.20:6686."); }
  if (url.protocol === 'http:' && !atHome(url.hostname)) throw new AddressProblem('An address outside your home has to start with https://, so nobody on the way can read your password.');
  // Somebody who types the bare number means movo's own port
  const bare = url.protocol === 'http:' && !url.port && !/:\d+/.test(first.split('/')[0]!);
  const parts = url.pathname.split('/').filter(Boolean), at = (name: string) => (parts[0] === name && parts[1] ? decodeURIComponent(parts[1]) : null);
  return {
    base: `${url.protocol}//${url.hostname}${bare ? `:${PORT}` : url.port ? `:${url.port}` : ''}`,
    invite: parts[0] === 'join' && url.hash.length > 8 ? url.hash.slice(1) : null,
    tv: at('tv') ?? (parts[0] === 'tv' ? url.searchParams.get('code') : null),
  };
}

/** "192.168.1.20:6686", as people read it */
export const short = (base: string) => base.replace(/^https?:\/\//, '');
