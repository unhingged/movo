import { goTo } from '../api/move';
import { frame } from '../tv/stage/keep';
import { tell } from './flow';

export const shutWays = () => { while (frame.busy()) frame.shut(); };

/** To another movo that this TV knows. The one it comes from keeps everybody who is signed in there. */
export async function goToHome(base: string, name: string) { shutWays(); tell({ to: { base, name } }); await goTo(base); }

/** A TV keeps nothing to look at: there one can only play, and for that movo has to be there. */
export const lookNow = async () => {};
export const sheetGone = () => new Promise((r) => setTimeout(r, 60));
