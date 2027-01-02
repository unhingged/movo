/** Which words must stay in one piece when text is very large. Short ones fit anyway, and very long ones may break. */
const LEAST = 8, MOST = 16;
const count = (word: string) => word.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
/** The name of a file, an address or a path: "arrival.1080p.mkv", "northlight.example". They have no better place to break. */
const code = (word: string) => /[\p{L}\p{N}][._:@][\p{L}\p{N}]/u.test(word) || word.includes('\\');

/** The long words of a text, without its numbers: what stays the same while a percentage counts up. */
export const longWords = (text: string) => text.split(/[\s\-\u2013/]+/).filter((w) => { const n = count(w); return n >= LEAST && n <= MOST && !code(w) && !/^[\d.,%]+$/.test(w); }).join(' ');

/** Whether one of these lines ends in the middle of a word that should have stayed in one piece: "Downloadi" and "ng, 41%". A comma that starts the next line counts too. */
export function brokenWord(lines: string[]) {
  const all = lines.join('');
  let at = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    at += lines[i]!.length;
    const before = all.slice(0, at).match(/[^\s\-\u2013/]+$/)?.[0] ?? '', after = all.slice(at).match(/^[^\s\-\u2013/]+/)?.[0] ?? '';
    if (/[\p{L}\p{N}]$/u.test(before) && /^[\p{L}\p{N},.;:!?)]/u.test(after) && longWords(before + after)) return true;
  }
  return false;
}
