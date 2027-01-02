import { expect, test } from 'bun:test';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { bytes, hash, keyOf, letters, signed, words, type Key } from './who';

const pair = (bits: number) => { const p = generateKeyPairSync('rsa', { modulusLength: bits }), k = p.publicKey.export({ format: 'jwk' }); return { key: { n: k.n!, e: k.e! } as Key, sign: (t: string, how = 'sha256') => sign(how, Buffer.from(t), p.privateKey).toString('base64url') }; };
const movo = pair(2048), other = pair(2048), once = letters(randomBytes(32)), AT = 'http://192.168.1.20:6686';

test('the hash is SHA-256, for every length around its blocks', () => {
  for (const n of [0, 1, 3, 55, 56, 57, 63, 64, 65, 119, 120, 200]) { const t = 'movo-who-1\nabc'.repeat(20).slice(0, n); expect(Buffer.from(hash(t)).toString('hex')).toBe(createHash('sha256').update(t).digest('hex')); }
});
test('letters and bytes', () => {
  for (const n of [0, 1, 2, 3, 31, 32, 256]) { const b = randomBytes(n), s = b.toString('base64url'); expect([letters(b), Buffer.from(bytes(s)!).toString('hex')]).toEqual([s, b.toString('hex')]); }
  expect(bytes('a+b=')).toBeNull();
});
test('only the movo with the other half', () => {
  const text = words(AT, once);
  expect(signed(movo.key, text, movo.sign(text))).toBe(true);
  expect(signed(movo.key, text, other.sign(text))).toBe(false);
  // Something else that it signed, an answer from before, and an answer for another address
  expect(signed(movo.key, text, movo.sign(once))).toBe(false);
  expect(signed(movo.key, text, movo.sign(words(AT, letters(randomBytes(32)))))).toBe(false);
  expect(signed(movo.key, text, movo.sign(words('http://192.168.1.21:6686', once)))).toBe(false);
  expect(signed(movo.key, text, movo.sign(text, 'sha1'))).toBe(false);
});
test('a larger key', () => { const big = pair(3072), text = words(AT, once); expect(signed(big.key, text, big.sign(text))).toBe(true); });
test('nonsense is never a yes', () => {
  const text = words(AT, once), good = movo.sign(text);
  for (const s of ['', 'AAAA', good.slice(1), `${good}A`, movo.key.n, letters(new Uint8Array(256)), letters(new Uint8Array(256).fill(255))]) expect(signed(movo.key, text, s)).toBe(false);
});
test('what is a key', () => {
  expect(keyOf(movo.key)).toEqual(movo.key);
  // Too small, an exponent that forgives forged padding, an even number, not a key at all
  for (const x of [null, 'x', {}, pair(1024).key, { ...movo.key, e: 'Aw' }, { ...movo.key, e: 'AQAA' }, { n: `${movo.key.n.slice(0, -1)}!`, e: 'AQAB' }, { n: 5, e: 'AQAB' }]) expect(keyOf(x)).toBeUndefined();
});
test('it takes no time that anybody would feel', () => { const text = words(AT, once), s = movo.sign(text), t = performance.now(); for (let i = 0; i < 20; i++) signed(movo.key, text, s); expect((performance.now() - t) / 20).toBeLessThan(20); });
/** From play/next/contract.md: made by movo itself. */
const SAID = {"key": {"n": "syQLFzJKTaqg2pZxc4VwZDn6s4SQgwgdTWvqPTHkF7nxIYfY_uVw2VvGyfaBS-5DDeAou8kXsZciVerclAHNloZi-iAdBmnJ7_Po-fw2oKZ2WvQMIF2r-_DGMY5-xTpfFfBKEABJgggRe3XSR365BAGOsATpWWymd8i_5sPyk4rInpmHkKBDLf_89YEyEGFUk5ZQE4kf-wdrYpBr9ppzThDCoxdiwo300PsgadJRl_flGR2td8lYkhztRWWtDrom83seWUHPIwPN8ojF0T6FGlT139VhQP8K0mfgn6rDS13c5RF798-7y-OO8gYVwoKq0pR9nNyH1zGSWsSQwHDrHVrkM_dYBseAWKeha_rvHGCW94x9uD3SpBSnhosTJpY5YshrGu-VgyFa5WFewmkfslaCsa6s4w-TmHA5TTmq9O0sKn6mvU_mGDjibfSHQyZo5BIBTkWsxMUxtRloe8fJpQ5n32Rv9XxUT5EuVUMskqnLq3Mx-R6ApuweritaGmdl", "e": "AQAB"}, "address": "http://192.168.1.20:8080", "nonce": "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8", "signature": "hdcVxXdNPjANfgAMOmsFeG_a1eGhO31iLPiFtDX6YOgzE4C8A3aJAuSbju5LN-4oGTCxiK9Ng__8MQ4scbQVRioY8naIl8J3QPS0SbNcFsdb1nqsjYCHRH-iz6tCLYJvJEMKhPXBuwXk7LgAAgOcBbTEIrj14Y8ognv-SVcS648qMWumf1sUR0KjtkkQ585IVzC0_tt3AGcCluNKHQHIISdqcD9Hf53YEJRJh2UoEu98wol083supPkfflSRSsSdJCTTWL4a8s4GQmiQoc3czKlk3juhsIINc1oWC-IRheB2SpGvnMUyD-K4FaVLLuOCOQmIibksySjJoEtcSzFm5pGBBRaZjUyoxf3BsxvNqk7AUZMIfP22FpDojD_mrv3hq5n-6dwjR5jDMmXR2I_2WCSfbFLsKrd9f-atpJjSuiOKGlp0AVZR_ZapMexjGNSGxYz7lhq7MSj0o81cOKaa8_zlftza7pVnVeLUhroTat3VETS6rZHPhooWRn72k1_z"};
test('what movo itself signed', () => {
  expect(signed(SAID.key, words(SAID.address, SAID.nonce), SAID.signature)).toBe(true);
  expect(signed(SAID.key, words('http://192.168.1.20:8081', SAID.nonce), SAID.signature)).toBe(false);
});
