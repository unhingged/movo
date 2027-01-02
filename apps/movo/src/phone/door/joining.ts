import type { InviteOffer } from '@/api/types';

/** An account that is being made: what the pages after the invite hand to each other. trouble is what movo said no to, on the page before. */
export const joining: { secret: string; offer: InviteOffer | null; name: string; email: string; trouble: { name?: string; email?: string } } = { secret: '', offer: null, name: '', email: '', trouble: {} };
export const begin = (secret: string, offer: InviteOffer) => Object.assign(joining, { secret, offer, name: '', email: offer.email ?? '', trouble: {} });
