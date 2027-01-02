import type { NavigationState, PartialState } from 'expo-router/react-navigation';

type State = NavigationState | PartialState<NavigationState>;
/** The tabs among everything that is open, wherever they are in it, and also while a sheet lies over them. */
export const tabsOf = (s: State | undefined): State | undefined => {
  if (!s || s.routes.some((r) => r.name === '(home)')) return s;
  for (const r of [s.routes[s.index ?? s.routes.length - 1], ...s.routes]) { const t = tabsOf(r?.state as State | undefined); if (t) return t; }
  return undefined;
};
