import { Component, type ComponentType, type ReactNode, Suspense } from 'react';

const given = new Map<string, ComponentType<any>[]>();

/** slices.ts calls this when the app starts, and in the dev server again after every change: so it starts from nothing. */
export function give(all: Record<string, ComponentType<any>>[]) {
  given.clear();
  for (const [name, part] of all.flatMap(Object.entries)) given.set(name, [...(given.get(name) ?? []), part]);
}

/** Whether a part gives something for this place. */
export const hasSlot = (name: string) => given.has(name);

/** Draws what other parts give for this place, or nothing. Everything besides name goes to them. */
export function Slot({ name, ...props }: { name: string; [prop: string]: unknown }) {
  return given.get(name)?.map((Part, i) => <Alone key={i}><Suspense fallback={null}><Part {...props} /></Suspense></Alone>);
}

/** A part that fails leaves its place empty, and the rest of the page stays. */
class Alone extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch(error: unknown) { console.error('A part of this page failed', error); }
  render() { return this.state.failed ? null : this.props.children; }
}
