import { expect, test } from 'bun:test';
import { answers, refused, signOf } from './signs';

test('an iPhone and an Apple TV', () => {
  const said: [string, ReturnType<typeof signOf>][] = [
    ['fetch failed: The request timed out.', 'silence'],
    ['fetch failed: A server with the specified hostname could not be found.', 'name'],
    ['fetch failed: Could not connect to the server.', 'unsure'],
    ['fetch failed: The network connection was lost.', 'silence'],
    ['fetch failed: The Internet connection appears to be offline.', 'offline'],
    ['fetch failed: The certificate for this server is invalid. You might be connecting to a server that is pretending to be “home.example” which could put your confidential information at risk.', 'cert'],
    ['fetch failed: An SSL error has occurred and a secure connection to the server cannot be made.', 'cert'],
  ];
  for (const [text, sign] of said) expect([text, signOf(text)]).toEqual([text, sign]);
});
test('Android', () => {
  const said: [string, ReturnType<typeof signOf>][] = [
    ['fetch failed: java.net.ConnectException: Failed to connect to /192.168.1.20:6686', 'refused'],
    ['fetch failed: java.net.NoRouteToHostException: Host unreachable', 'silence'],
    ['fetch failed: java.net.SocketTimeoutException: failed to connect to /192.168.1.20 (port 6686) after 10000ms', 'silence'],
    ['fetch failed: java.net.UnknownHostException: Unable to resolve host "home.example": No address associated with hostname', 'name'],
    ['fetch failed: javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.', 'cert'],
    ['fetch failed: javax.net.ssl.SSLPeerUnverifiedException: Hostname home.example not verified', 'cert'],
    ['fetch failed: javax.net.ssl.SSLException: Unsupported or unrecognized SSL message', 'other'],
  ];
  for (const [text, sign] of said) expect([text, signOf(text)]).toEqual([text, sign]);
});
test('words nobody here knows claim nothing', () => { for (const text of ['', 'fetch failed: Unknown error', 'fetch failed: Nem sikerült csatlakozni a kiszolgálóhoz.', 'fetch failed: java.io.IOException: unexpected end of stream']) expect(signOf(text)).toBe('silence'); });
test('the second look of an iPhone', () => {
  expect(['The operation couldn’t be completed. Connection refused', 'The operation couldn’t be completed. Host is down', 'The operation couldn’t be completed. No route to host', ''].map(refused)).toEqual([true, false, false, false]);
});
test('who gave an answer', () => {
  expect(answers(200, { person: null, setupDone: true, serverName: '', version: '0.2.0' })).toBeNull();
  // A page of a hotel, of a router, of a proxy with nothing behind it
  expect([answers(200, undefined), answers(200, { ok: true }), answers(502, undefined), answers(503, { error: 'no' })]).toEqual(['other', 'other', 'other', 'other']);
  expect(answers(503, { code: 'updating', message: 'movo is still checking its new version.' })).toBe('starting');
  expect(answers(422, { code: 'data', message: "There isn't enough room on the disk." })).toBe('stuck');
  // movo says no, so it is there
  expect(answers(403, { code: 'not-allowed', message: "Your account can't do this." })).toBeNull();
});
