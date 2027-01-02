import { router } from 'expo-router';
import { goTo } from '../api/move';
import { flow, tell } from './flow';
import { ROUTE } from './open';
import { lookAtWhatWasHere } from './was';

export function shutWays() { if (!ROUTE) tell({ sheet: null }); else if (router.canGoBack()) router.back(); }

/** Until the sheet has gone down. A screen that is taken away under it would leave an iPhone with a sheet that belongs to nobody. */
export const sheetGone = () => new Promise((r) => setTimeout(r, ROUTE ? 420 : 60));

/** To another movo of this device. The door closes, says its name and opens again when it answers. The home somebody comes from keeps its sign-in. */
export async function goToHome(base: string, name: string) { shutWays(); tell({ to: { base, name } }); await sheetGone(); await goTo(base); }

/** The library as it was. movo goes on looking meanwhile. */
export async function lookNow() {
  const over = flow().reads || !!flow().sheet;
  if (over) shutWays();
  if (over) await sheetGone();
  if (lookAtWhatWasHere()) setTimeout(() => router.navigate('/library'), 120);
}
