import { DEVICE } from '../api/device';
import type { IconName } from '../look';
import { clock } from '../look/text';

/**
 * gone: the file can't be opened. slow: movo converts, and that takes longer than the film runs. thin: the line is slower than the picture is large. line: movo doesn't answer.
 * busy: others have all the conversions. colours: only a Dolby Vision screen can show them. broken: it stopped twice in a row, or movo said something else.
 */
export type WrongKind = 'gone' | 'slow' | 'thin' | 'line' | 'busy' | 'colours' | 'broken';
/** says: movo's own sentence, where it knows more than this app */
export interface Wrong { kind: WrongKind; says?: string }
export interface Told {
  icon: IconName;
  /** It is broken, and not only in the way */
  bad?: boolean;
  title: string;
  text: string[];
  /** What the main button says. smaller: playing.setMost(playing.smaller), again: playing.again(), leave: close the player */
  main: { text: string; does: 'again' | 'smaller' | 'leave' };
  second?: { text: string; does: 'wait' | 'leave' };
}

const THIS = DEVICE.tv ? 'This TV' : DEVICE.kind === 'ipad' ? 'This iPad' : DEVICE.tablet ? 'This tablet' : 'This phone', back = { text: 'Back', does: 'leave' as const };

/** What to say when a film doesn't play: what is wrong, and one button that helps. The same words on every screen, and those of the browser. */
export function tell(w: Wrong, film: { name?: string; at: number; /** The person can open Health */ runs: boolean; /** The names of whoever runs movo, when they are known */ who?: string; /** A picture smaller than this one exists */ smaller: boolean }): Told {
  const less = film.smaller ? { main: { text: 'Take the small picture', does: 'smaller' as const }, second: { text: 'Keep waiting', does: 'wait' as const } } : { main: { text: 'Try again', does: 'again' as const }, second: { text: 'Keep waiting', does: 'wait' as const } };
  const help = film.smaller ? ['A smaller picture is less work.'] : [];
  switch (w.kind) {
    case 'gone': return { icon: 'film', bad: true, title: "The file isn't there", text: w.says ? [w.says] : [`movo knows ${film.name || 'this film'}, but can't open its file any more. Perhaps the disk is off, or somebody moved it.`, film.runs ? 'Health says more about it.' : `${film.who || 'Whoever runs movo'} can see in Health what is wrong.`], main: { text: 'Try again', does: 'again' }, second: back };
    case 'slow': return { icon: 'gauge', title: "The server can't keep up", text: ['It converts the film while you watch, and that takes longer than the film runs.', ...help], ...less };
    case 'thin': return { icon: 'gauge', title: 'The line is too slow for this picture', text: ['The film needs more than what comes through right now.', ...(film.smaller ? ['A smaller picture needs less.'] : [])], ...less };
    case 'line': return { icon: 'wifioff', title: 'No connection to movo', text: [film.at >= 1 ? `Your place is kept, at ${clock(film.at)}. It goes on by itself as soon as movo answers.` : 'It goes on by itself as soon as movo answers.'], main: { text: 'Try now', does: 'again' }, second: back };
    case 'busy': return { icon: 'clock', title: 'The server is busy', text: [`It already converts as many films at once as it may, and ${THIS.replace('This', 'this')} needs this one converted too.`, 'Try again in a while. On a screen that can play the file as it is, it starts at once.'], main: { text: 'Try again', does: 'again' }, second: back };
    case 'colours': return { icon: 'film', bad: true, title: `${THIS} can't show these colours`, text: [w.says ?? 'Only a screen with Dolby Vision can, and movo can\'t change them.'], main: { text: 'Back', does: 'leave' } };
    case 'broken': return { icon: 'film', bad: true, title: 'The film stopped', text: [w.says ?? 'movo started it once more, and it stopped again. The file may be damaged.'], main: { text: 'Try again', does: 'again' }, second: back };
  }
}
