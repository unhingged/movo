import * as Network from 'expo-network';
import { AppState } from 'react-native';
import { isMovo } from './door';
import type { Found } from './found';
import { given } from './lent';
import { rounds } from './rounds';
import { keyOf } from './who';

export type { Found };
const PORT = 6686, was = { through: false }, at = (host: string) => (host.includes('://') ? host : `http://${host}:${PORT}`);

/**
 * Looks for movo on the Wi-Fi this device is on, by asking each of the 254 addresses next to its own. movo mostly runs in Docker, and there a server can't
 * announce itself to a home network, so it has to be looked for. found is called for each one, as soon as it answers. kept-off: Local Network is off for movo.
 */
export async function lookAround(found: (f: Found) => void, signal: AbortSignal): Promise<'done' | 'no-wifi' | 'kept-off'> {
  const own = await Network.getIpAddressAsync().catch(() => '0.0.0.0'), part = /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(own);
  const near = part && part[1] !== '0.0.0' && !own.startsWith('127.') ? Array.from({ length: 254 }, (_, i) => i + 1).filter((n) => n !== Number(part[2])).sort((a, b) => Math.abs(a - Number(part[2])) - Math.abs(b - Number(part[2]))).map((n) => `${part[1]}.${n}`) : [];
  /* Only while building: a test says who lives here */ const say = given('near');
  const how = await rounds({
    // The names a router often gives, the simulator's own computer, then everybody near
    hosts: say ? say.split(',') : ['movo.local', 'movo', ...(__DEV__ ? ['127.0.0.1', own] : []), ...near],
    ask: (host, late) => isMovo(at(host), late),
    front: () => AppState.currentState !== 'inactive' && AppState.currentState !== 'background',
    hear: (f) => { const s = AppState.addEventListener('change', f); return () => s.remove(); },
    was,
  }, (host, me) => found({ base: at(host), version: me.version, name: me.serverName, key: keyOf(me.key), ready: me.setupDone }), signal);
  return near.length || say ? how : 'no-wifi';
}
