import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Gather, Lined } from './Gather';
import { Line } from './Line';
import { pt } from './pt';
import { Calm } from './Room';

/** Lines of so many. */
export const lines = <X,>(all: X[], n: number): X[][] => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n));
/** Things in lines under each other, inside a page that scrolls. A long list belongs in the page's `list`. */
export function Grid<X>({ items, of, n, gap = 20, rows = 20, cards, children }: { items: X[]; of: (x: X) => string; n: number; gap?: number; rows?: number; /** `of` says a title, and they can be gone through as large cards */ cards?: boolean; children: (x: X, i: number) => ReactNode }) {
  const all = lines(items, n), Goes = cards ? Lined : Plain, grid = <View style={{ gap: pt(rows) }}>{all.map((line, i) => <Goes key={of(line[0]!)} n={i}><Calm><Line block={false} full={line.length === n} align="flex-start" gap={pt(gap)}>{line.map((x, k) => <View key={of(x)}>{children(x, i * n + k)}</View>)}</Line></Calm></Goes>)}</View>;
  return cards ? <Gather lines={all.map((l) => l.map(of))}>{grid}</Gather> : grid;
}
const Plain = ({ children }: { n: number; children: ReactNode }) => children;
