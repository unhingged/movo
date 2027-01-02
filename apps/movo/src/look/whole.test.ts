import { expect, test } from 'bun:test';
import { brokenWord, longWords } from './whole';

test('a word that was broken', () => {
  expect(brokenWord(['Downloadi', 'ng, 41%'])).toBe(true);
  expect(brokenWord(['Open ', 'Northligh', 't'])).toBe(true);
  expect(brokenWord(['Severanc', 'e'])).toBe(true);
  expect(brokenWord(['No, ', 'Kezdőlap', 'ok'])).toBe(true);
  // Its comma alone on the next line
  expect(brokenWord(['Downloading', ', 41%'])).toBe(true);
  // One word over three lines
  expect(brokenWord(['Downl', 'oadi', 'ng'])).toBe(true);
});

test('lines that end where they may', () => {
  expect(brokenWord(['Downloading, ', '41%'])).toBe(false);
  expect(brokenWord(['Downloading,\n', '41%'])).toBe(false);
  expect(brokenWord(['Downloading'])).toBe(false);
  expect(brokenWord([])).toBe(false);
  expect(brokenWord(['well-', 'established'])).toBe(false);
  expect(brokenWord(['In /media/', 'downloads'])).toBe(false);
  // Short words, very long ones, file names and addresses may break
  expect(brokenWord(['anot', 'her one'])).toBe(false);
  expect(brokenWord(['Donaudampfschiff', 'fahrtsgesellschaft'])).toBe(false);
  expect(brokenWord(['arrival.108', '0p.mkv'])).toBe(false);
  expect(brokenWord(['northlight.e', 'xample'])).toBe(false);
  expect(brokenWord(['192.168.1.2', '0:8080'])).toBe(false);
});

test('a percentage that counts up is still the same text', () => {
  expect(longWords('Downloading, 41%')).toBe('Downloading,');
  expect(longWords('Downloading, 42%')).toBe(longWords('Downloading, 9%'));
  expect(longWords('2 seasons')).toBe('');
  expect(longWords('Waiting for approval')).toBe('approval');
  expect(longWords('/media/Movies')).toBe('');
});
