/** One subtitle: from and to in seconds of the film. text has lines, and <i> stays as a mark for slanted words. */
export interface Cue { from: number; to: number; text: string; /** It belongs at the top, because something is written at the bottom */ top: boolean }

const time = (t: string) => t.split(':').reduce((n, x) => n * 60 + Number(x.replace(',', '.')), 0);
const plain = (t: string) => t.replace(/<(?!\/?i\b)[^>]*>/gi, '').replace(/<i\b[^>]*>/gi, '<i>').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&lrm;|&rlm;/g, '').replace(/&amp;/g, '&').trim();

/** WebVTT, as movo sends it. movo draws subtitles itself, so they look the same on all devices and can be moved in time. */
export function readVtt(file: string): Cue[] {
  const all: Cue[] = [];
  for (const block of file.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n'), i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const m = /([\d:.,]+)\s*-->\s*([\d:.,]+)(.*)/.exec(lines[i]!), text = plain(lines.slice(i + 1).join('\n'));
    if (!m || !text) continue;
    const from = time(m[1]!), to = time(m[2]!), line = /\bline:(-?\d+)/.exec(m[3]!);
    if (to > from) all.push({ from, to, text, top: !!line && Number(line[1]) >= 0 && Number(line[1]) < 50 });
  }
  return all.sort((a, b) => a.from - b.from);
}

/** What is said at this moment. Two people at once are two cues. */
export function cuesAt(all: Cue[], at: number): Cue[] {
  // The last one that has begun, by halves: a film has 1500 of them, and this runs four times a second
  let lo = 0, hi = all.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (all[mid]!.from <= at) lo = mid + 1; else hi = mid; }
  const now: Cue[] = [];
  for (let i = lo - 1; i >= 0 && i >= lo - 6; i--) if (all[i]!.to > at) now.unshift(all[i]!);
  return now;
}
