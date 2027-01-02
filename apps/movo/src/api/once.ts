/** All pages of a list as one, and every title once: the movie database moves its lists while somebody goes on in them, and then one comes a second time. It stays where it came first. */
export function once<X extends { id: string }>(pages: { titles: X[] }[] | undefined): X[] {
  const all = new Map<string, X>();
  for (const p of pages ?? []) for (const t of p.titles) if (!all.has(t.id)) all.set(t.id, t);
  return [...all.values()];
}
