import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Alert, Platform } from 'react-native';
import { DEVICE } from '../api/device';
import { onSession, session } from '../api/session';
import { put } from './Question';
import { makeSays, tellsWhy, type Message } from './says';

/** if (await ask({ title, text, ok })) … An iPhone's own alert, and on an Android phone the drawn one. Only for what can't be taken back. For the rest, do it and offer Undo in a message (say). ok says what happens: "Remove", not "OK". */
export const ask = ({ title, text, ok, cancel = 'Cancel', danger }: { title: string; text: string; ok: string; cancel?: string; danger?: boolean }) => new Promise<boolean>((resolve) => {
  if (DROID) return put({ title, text, ok, cancel, danger, answer: resolve });
  Alert.alert(title, text, [{ text: cancel, style: 'cancel', onPress: () => resolve(false) }, { text: ok, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) }], { cancelable: true, onDismiss: () => resolve(false) });
});

const DROID = Platform.OS === 'android' && !DEVICE.tv;

/** A screen reader is on. Asked ahead, because a message needs it in the moment it comes */
let reads = false;
void AccessibilityInfo.isScreenReaderEnabled().then((yes) => { reads = yes; });
AccessibilityInfo.addEventListener('screenReaderChanged', (yes) => { reads = yes; });

/** Reads something out, once. atOnce: it went wrong, so it doesn't wait for a pause */
export const aloud = (text: string, atOnce = false) => (Platform.OS === 'ios' ? AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: !atOnce }) : AccessibilityInfo.announceForAccessibility(text));
/** So long something stands there that goes by itself: longer with a screen reader */
export const stands = (ms: number) => (reads ? 15_000 : ms);

/** The one small message: what is there now, and what comes next (says.ts). It is drawn once, in the root layout (Toasts). */
export const says = makeSays({
  after: (ms, then) => { const t = setTimeout(then, ms); return () => clearTimeout(t); },
  now: Date.now,
  reads: () => reads,
  aloud,
});
let whose = '';
onSession(() => { const { base, now } = session(), is = `${base} ${now}`; if (is !== whose) { whose = is; says.clear(); } });
/** What is said right now, for whoever draws it. null: nothing. */
export const useSaid = () => useSyncExternalStore(says.hear, () => says.now);

/** A TV has Undo on the card that was just pressed, and no message then. It says here how: true when it has taken the message. */
let takes: ((m: Message) => boolean) | null = null;
export const undoIsOn = (f: typeof takes) => { takes = f; };

/** say({ text: 'Dune is off this row', act: { says: 'Undo', do: … } }): one short sentence, for what the screen doesn't show. What the screen shows needs no message, and an error stands where somebody pressed. Gives back how to take it away before its time, for when it isn't true any more. */
export function say({ text, ...rest }: Message): () => void {
  if (!text) return () => {};
  const m: Message = { ...rest, text: text.replace(/\.$/, '') };
  if (!DEVICE.tv) return says.say(m);
  if (m.act && takes?.(m)) return () => {};
  // The message never has the focus on a TV, so nobody could press a button on it, and nobody hears of one
  return says.say({ ...m, act: undefined, opens: undefined });
}
/** The short way: toast('Link turned off', () => …), with a tick, and with Undo when you give one. Never for an error. Undo gives back its promise, so that it can say when it didn't work. */
export const toast = (text: string, undo?: () => unknown, sign?: Message['sign']) => say({ text, sign, act: undo && { says: 'Undo', do: () => tries(undo, "movo couldn't take that back") } });
/** Something went wrong, and the place where somebody pressed is gone. Everywhere else the words stand there (WrongHere). again: what "Try again" does. */
export const failed = (text: string, again?: () => unknown) => say({ text, sign: 'warn', tone: 'fail', act: again && { says: 'Try again', do: () => tries(again, text) } });
/** What movo itself says about an error, or else these words. Nobody answered: the other message says that already. */
export const reason = (e: unknown, text: string) => (tellsWhy(e) ? (e as Error).message : text);
/** Does it, and when it doesn't work, a message says so. Where movo itself says why, trying again wouldn't help. Where nobody answered it is offered. */
export function tries(does: () => unknown, text: string) { void Promise.resolve(does()).catch((e: unknown) => wentWrong(e, text, does)); }
/** The same for an error that is there already. */
export const wentWrong = (e: unknown, text: string, again: () => unknown) => failed(reason(e, text), tellsWhy(e) ? undefined : again);
