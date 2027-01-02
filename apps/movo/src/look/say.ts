/* A copy of web/src/kit/say.ts: the same state is the same sentence everywhere. Change both. */
import type { RequestState, RequestView, StuckCode } from '../api/types';
import type { IconName } from './Icon';

/** The only colours movo has. Each one is a state, and always comes with an icon and words. */
export type Tone = 'ready' | 'run' | 'need' | 'fail' | 'off';
export interface Said {
  tone: Tone;
  icon: IconName;
  text: string;
}
export type Step = Pick<RequestView, 'state' | 'percent' | 'stuck' | 'holdUntil' | 'paused' | 'copy'>;

/** What holds it up, in a few words. */
export const STUCK: Record<StuckCode, string> = { nothing: 'Nothing good enough yet', stalled: 'Stalled', client: 'Waiting for the download app', space: 'Not enough space', check: 'Waiting for a check', sites: 'No indexer answers' };
const STATE: Record<RequestState, Said> = {
  asked: { tone: 'need', icon: 'clock', text: 'Waiting for approval' },
  approved: { tone: 'run', icon: 'check', text: 'Approved' },
  searching: { tone: 'run', icon: 'search', text: 'Looking for it' },
  nothing: { tone: 'need', icon: 'warn', text: 'Nothing good enough yet' },
  found: { tone: 'run', icon: 'check', text: 'Found a good one' },
  downloading: { tone: 'run', icon: 'download', text: 'Downloading' },
  importing: { tone: 'run', icon: 'folder', text: 'Adding to the library' },
  ready: { tone: 'ready', icon: 'play', text: 'Ready to watch' },
  declined: { tone: 'fail', icon: 'close', text: 'Declined' },
};

function starts(at: Date): string {
  const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
  const hours = (at.getTime() - Date.now()) / 3_600_000;
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  if (days > 6) return `Starts on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}${time === '0:00' ? '' : ` at ${time}`}`;
  if (days === 1 && at.getHours() >= 6) return `Starts tomorrow at ${time}`;
  if (hours < 24) return `Starts ${at.getHours() < 6 || at.getHours() >= 18 ? 'tonight' : 'today'} at ${time}`;
  return `Starts on ${at.toLocaleDateString('en-US', { weekday: 'long' })} at ${time}`;
}

/** One sentence and one tone for every state, so a page, a list and a message never disagree. */
export function say(r: Step): Said {
  const percent = Math.round(r.percent);
  if (r.stuck?.unfinished) return { tone: 'need', icon: 'disk', text: 'No room to download' };
  if (r.stuck) return { tone: 'need', icon: r.stuck.code === 'check' ? 'eye' : 'warn', text: STUCK[r.stuck.code] };
  if (r.holdUntil) return { tone: 'run', icon: 'clock', text: starts(new Date(r.holdUntil)) };
  if (r.paused) return { tone: 'off', icon: 'pause', text: `Paused at ${percent}%` };
  if (r.state === 'importing' && r.copy) return { ...STATE.importing, text: `Adding to the library, ${Math.round(r.copy.percent)}%` };
  return r.state === 'downloading' ? { ...STATE.downloading, text: `Downloading, ${percent}%` } : STATE[r.state];
}
