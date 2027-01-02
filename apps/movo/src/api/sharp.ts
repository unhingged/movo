import type { Me } from './types';

/**
 * Whether to ask for the sharp picture of an episode. A movo up to 0.3 has none and says nothing about it, and one where they are switched off says no: there an app never asks. Before movo has said
 * who is here the app doesn't know, and asks once, because the sharp one may be on the device already.
 */
export const makesSharp = (me: Pick<Me, 'sharpStills'> | undefined) => !me || me.sharpStills === true;
