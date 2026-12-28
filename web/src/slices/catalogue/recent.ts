const key = (person: string) => `movo.searches.${person}`;

/** The last searches stay in this browser. They are nobody else's business. */
export function recent(person: string): string[] {
  try { return (JSON.parse(localStorage.getItem(key(person)) ?? '[]') as string[]).slice(0, 6); } catch { return []; }
}
export function remember(person: string, text: string) {
  const q = text.trim();
  if (q) save(person, [q, ...recent(person).filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6));
}
export function save(person: string, all: string[]) {
  try { localStorage.setItem(key(person), JSON.stringify(all)); } catch { /* Without storage nothing is remembered */ }
}
