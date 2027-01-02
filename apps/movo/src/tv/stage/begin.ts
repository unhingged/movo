/** Which lines of a text stand there when only the first ones may: the whole ones, and the last one with what follows it, so that it is cut with three dots. undefined: all of it fits. further: there is more text than these lines show. */
export function firstOf(all: string[], lines: number, further: boolean): { whole: string[]; last: string } | undefined {
  if (all.length <= lines && !further) return undefined;
  const at = (i: number) => (all[i] ?? '').trim();
  return { whole: Array.from({ length: Math.min(lines, all.length) - 1 }, (_, i) => at(i)), last: [at(Math.min(lines, all.length) - 1), at(lines) || '\u2026'].join(' ') };
}
