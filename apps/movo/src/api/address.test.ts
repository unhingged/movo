import { describe, expect, test } from 'bun:test';
import { AddressProblem, atHome, read } from './address';

describe('where movo is', () => {
  test('what people type', () => {
    expect(read('192.168.1.20:6686').base).toBe('http://192.168.1.20:6686');
    expect(read(' 192.168.1.20 ').base).toBe('http://192.168.1.20:6686');
    expect(read('http://nas.local').base).toBe('http://nas.local:6686');
    expect(read('nas').base).toBe('http://nas:6686');
    expect(read('movo.example.com').base).toBe('https://movo.example.com');
    expect(read('https://movo.example.com:8443/requests').base).toBe('https://movo.example.com:8443');
    expect(read('http://192.168.1.20:80').base).toBe('http://192.168.1.20');
  });
  test('the link of an invite, and the picture on a TV', () => {
    expect(read('http://192.168.1.20:6686/join/K7M4#abcdefghijkl')).toEqual({ base: 'http://192.168.1.20:6686', invite: 'abcdefghijkl', tv: null });
    expect(read('http://192.168.1.20:6686/join/K7M4').invite).toBeNull();
    expect(read('http://192.168.1.20:6686/tv/4K7M2P').tv).toBe('4K7M2P');
  });
  test('an iPhone and an Apple TV let the same endings through without https, and nothing else', async () => {
    const { NSExceptionDomains: ends, NSAllowsArbitraryLoads: all } = ((await import('../../app.config')).default.ios!.infoPlist as { NSAppTransportSecurity: { NSExceptionDomains: object; NSAllowsArbitraryLoads: boolean } }).NSAppTransportSecurity;
    expect([all, Object.keys(ends)]).toEqual([false, ['lan', 'home', 'internal', 'home.arpa']]);
    expect(Object.keys(ends).every((end) => atHome(`nas.${end}`) && read(`nas.${end}`).base === `http://nas.${end}:6686`)).toBe(true);
  });
  test('never a password in the open on the internet', () => {
    for (const bad of ['http://movo.example.com', 'http://8.8.8.8:6686', 'http://172.32.0.1', '', 'two words', 'ftp://192.168.1.20', 'http://me@192.168.1.20', 'http://192.168.1.20.example.com']) expect(() => read(bad)).toThrow(AddressProblem);
    expect(atHome('192.168.1.20.example.com')).toBe(false);
    expect(['10.0.0.4', '172.20.1.1', '100.100.1.2', 'fd12:3456::1', '[fe80::1]', 'localhost'].every(atHome)).toBe(true);
  });
});
