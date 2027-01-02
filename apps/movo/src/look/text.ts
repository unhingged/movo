/* The first half is a copy of web/src/kit/text.ts. Change both. */
/** "1 season", "3 seasons", "2 people" */
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

/** "Dune", "Dune and Her", "Dune, Her and Coco" */
export const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** Bytes, as people say them: "40 MB", "0.9 GB", "7.8 GB", "1.8 TB" */
export function gb(bytes: number): string {
  const n = bytes / 1e9;
  if (n >= 1000) return `${(n / 1000).toFixed(1)} TB`;
  if (n < 0.095) return `${Math.max(1, Math.round(n * 1000))} MB`;
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} GB`;
}

/** "Just now", "4 min ago", "3 h ago", "Yesterday", "6 days ago" */
export function ago(at: string, now = Date.now()): string {
  const m = Math.round((now - Date.parse(at)) / 60_000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return m < 2880 ? 'Yesterday' : `${Math.floor(m / 1440)} days ago`;
}

/** A hue from an id, so the same person or title always gets the same one */
export const hue = (id: string, times: number, start: number) => [...id].reduce((n, c) => (n * times + c.charCodeAt(0)) % 360, start);

/** "2 h 46 min", "38 min" */
export function long(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60)), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

/** "1:04:09", "3:07": a place in a film. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
