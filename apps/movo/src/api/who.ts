/* Whether an address is the movo that somebody knows. Every movo has a lasting key of two halves. The app keeps the public one from the day somebody signed in there, and before a sign-in goes to an address
   that doesn't prove itself by a certificate, that address has to sign something new with the other half. RSA with SHA-256 (PKCS #1 v1.5), because checking it needs only these lines and no package.
   Nothing here is secret: no key is made here, and nothing is signed. Without the device, so that it can be tested. */

/** The public half, as in a JWK: base64url without "=" */
export interface Key { n: string; e: string }

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** base64url to bytes. null: it isn't that. */
export function bytes(s: string): Uint8Array | null {
  const out: number[] = [];
  let hold = 0, bits = 0;
  for (const c of s) { const v = LETTERS.indexOf(c); if (v < 0) return null; hold = ((hold << 6) | v) & 0xffff; bits += 6; if (bits >= 8) { bits -= 8; out.push((hold >> bits) & 255); } }
  return new Uint8Array(out);
}
export function letters(b: ArrayLike<number>): string {
  let out = '', hold = 0, bits = 0;
  for (let i = 0; i < b.length; i++) { hold = ((hold << 8) | b[i]!) & 0xffff; bits += 8; while (bits >= 6) { bits -= 6; out += LETTERS[(hold >> bits) & 63]; } }
  return bits ? out + LETTERS[(hold << (6 - bits)) & 63] : out;
}
const hexOf = (b: ArrayLike<number>) => { let s = ''; for (let i = 0; i < b.length; i++) s += b[i]!.toString(16).padStart(2, '0'); return s; };
const number = (b: Uint8Array) => BigInt(`0x${hexOf(b) || '0'}`);

/** A key as movo says it, or as it was kept. Whatever isn't one is as good as none. Under 2048 bits none is taken, and above 4096 none is worth the wait. */
export function keyOf(x: unknown): Key | undefined {
  const { n, e } = (x ?? {}) as Partial<Key>;
  if (typeof n !== 'string' || typeof e !== 'string' || n.length > 700 || e.length > 8) return undefined;
  const N = bytes(n), E = bytes(e);
  if (!N || !E || !N[0]) return undefined;
  const size = N.length * 8, small = number(E);
  return size >= 2048 && size <= 4096 && (N[N.length - 1]! & 1) === 1 && small >= 65537n && (small & 1n) === 1n ? { n, e } : undefined;
}
export const sameKey = (a: Key | undefined, b: Key | undefined) => a?.n === b?.n && a?.e === b?.e;

const FIRST = (() => { const p: number[] = []; for (let n = 2; p.length < 64; n++) if (p.every((x) => n % x)) p.push(n); return p; })();
const part = (x: number) => Math.floor((x - Math.floor(x)) * 2 ** 32) | 0, K = FIRST.map((p) => part(Math.cbrt(p))), H = FIRST.slice(0, 8).map((p) => part(Math.sqrt(p)));
/** SHA-256 of a text of plain letters. */
export function hash(text: string): Uint8Array {
  const size = text.length, m = new Uint8Array(((size + 72) >> 6) << 6), h = [...H], w = new Int32Array(64), turn = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < size; i++) m[i] = text.charCodeAt(i);
  m[size] = 128; new DataView(m.buffer).setUint32(m.length - 4, size * 8);
  const view = new DataView(m.buffer);
  for (let at = 0; at < m.length; at += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? view.getInt32(at + i * 4) : (w[i - 16]! + (turn(w[i - 15]!, 7) ^ turn(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3)) + w[i - 7]! + (turn(w[i - 2]!, 17) ^ turn(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10))) | 0;
    let [a, b, c, d, e, f, g, z] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const x = (z + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0, y = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + x) | 0; d = c; c = b; b = a; a = (x + y) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((x, i) => { h[i] = (h[i]! + x) | 0; });
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer);
  h.forEach((x, i) => o.setInt32(i * 4, x));
  return out;
}

/** What movo signs: a word, so that a signature for this is never one for something else, the address that was asked, and what the app has just made up. */
export const words = (address: string, nonce: string) => `movo-who-1\n${address}\n${nonce}`;
/** What stands before the hash in every signature of this kind (RFC 8017, 9.2) */
const SHA256 = '3031300d060960864801650304020105000420';

/** Whether whoever has the other half of this key signed this text. The whole of what comes out is compared, and not only the part that matters. */
export function signed(key: Key, text: string, sign: string): boolean {
  const N = bytes(key.n), E = bytes(key.e), S = bytes(sign);
  if (!keyOf(key) || !N || !E || !S || S.length !== N.length) return false;
  const n = number(N), s = number(S);
  if (s >= n) return false;
  let out = 1n, power = s, e = number(E);
  while (e) { if (e & 1n) out = (out * power) % n; power = (power * power) % n; e >>= 1n; }
  const end = SHA256 + hexOf(hash(text));
  return out === BigInt(`0x0001${'ff'.repeat(N.length - 3 - end.length / 2)}00${end}`);
}
