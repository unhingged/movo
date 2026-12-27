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

/** movo often runs on plain http at home, where the browser has no navigator.clipboard */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text).then(() => true, () => false);
  const at = document.activeElement as HTMLElement | null;
  const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  box.style.cssText = 'position: fixed; opacity: 0;';
  // Next to the button: an open sheet makes everything outside it unreachable
  (at?.parentElement ?? document.body).append(box);
  box.select();
  const done = document.execCommand('copy');
  box.remove();
  at?.focus({ preventScroll: true });
  return done;
}
