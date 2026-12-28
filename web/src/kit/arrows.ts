/** In a group of choices the arrow keys go from one to the next, and choose it. */
export function arrows(e: React.KeyboardEvent<HTMLElement>) {
  const way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!way) return;
  e.preventDefault();
  const all = [...e.currentTarget.parentElement!.querySelectorAll<HTMLElement>('[role="radio"]')], next = all[(all.indexOf(e.currentTarget) + way + all.length) % all.length];
  next?.focus();
  next?.click();
}
