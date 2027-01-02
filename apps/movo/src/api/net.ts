import * as Network from 'expo-network';
import { given } from './lent';
import type { Net } from './lost';

const { CELLULAR, NONE, UNKNOWN } = Network.NetworkStateType;
const netOf = (n: Network.NetworkState): Net => (given('open')?.includes('away=1') ? 'cell' : n.type === NONE || n.isConnected === false ? 'none' : n.type === CELLULAR ? 'cell' : !n.type || n.type === UNKNOWN ? 'unknown' : 'other');

/** An Android phone speaks up whenever its signal gets a little better or worse. The same kind of network counts once in this time, and what comes in between counts at its end. */
const CALM = 10_000;
/** How this device is connected, now and at every change. The system also speaks up when a VPN comes or goes, although the kind stays the same. */
export function onNet(hear: (net: Net) => void) {
  let was: Net | null = null, at = 0, later: ReturnType<typeof setTimeout> | undefined;
  const say = (n: Net) => { clearTimeout(later); later = undefined; was = n; at = Date.now(); hear(n); };
  void Network.getNetworkStateAsync().then((n) => { if (was === null) say(netOf(n)); }, () => {});
  const ear = Network.addNetworkStateListener((state) => { const n = netOf(state), rest = at + CALM - Date.now(); if (n !== was || rest <= 0) say(n); else later ??= setTimeout(() => say(n), rest); });
  return () => { clearTimeout(later); ear.remove(); };
}
