import { queries } from './client';
import { moved, visit } from './homes';
import { put, session } from './session';

/** Until React has taken every screen of the old home away, with its requests, its pictures and its live connection. */
const taken = () => new Promise((r) => setTimeout(r, 80));
const forget = async () => { await queries.cancelQueries(); queries.clear(); };

/**
 * To another movo, on a phone: to its door, or straight in when somebody is signed in there. The home somebody comes from keeps its sign-in.
 * In between there is no screen and no sign-in at all, so nothing of one home can ask the other one.
 */
export async function goTo(base: string) {
  if (base === session().base) return;
  if (session().now) { await put({ ...session(), moving: true }, false); await forget(); await taken(); }
  await forget();
  await put({ ...visit(session(), base), moving: false });
  await taken();
}
/** The same movo at another address. It has proven that it is the same one (lost/check.ts), so everybody who is signed in there stays signed in. */
export async function moveTo(base: string) {
  if (base === session().base) return;
  await put({ ...session(), moving: true }, false); await forget(); await taken();
  await put({ ...moved(session(), base), moving: false });
  await taken();
}
/** Away from another movo's door without going in: everything is as before. */
export async function comeBack() { const { from } = session(); if (from) await goTo(from); }
