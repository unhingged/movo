import { left, release, size } from '@/api/downloads';
import type { DownloadView } from '@/api/types';
import type { IconName, Tone } from '@/look';
import { STUCK } from '@/look/say';
import { res } from '@/phone/requests/words';

/** One download in words. runs: it can be paused. */
export function loadSays(d: DownloadView): { what: string; says: string; tone: Tone; icon: IconName; runs: boolean } {
  const percent = Math.round(d.percent), runs = d.state === 'downloading' && !d.stuck, copy = d.stuck ? null : d.copy, time = copy?.minutesLeft != null ? copy.minutesLeft * 60 : runs && !d.paused && d.speed > 0 ? d.secondsLeft : null;
  const [tone, icon, says]: [Tone, IconName, string] = d.stuck ? ['need', 'warn', STUCK[d.stuck.code] ?? d.stuck.text] : d.state === 'filing' ? ['run', 'folder', copy ? `Copying, ${Math.round(copy.percent)}%` : d.detail] : d.paused ? ['off', 'pause', `Paused at ${percent}%`] : d.state === 'starting' ? ['run', 'download', d.detail] : d.speed > 0 ? ['run', 'download', `Downloading, ${percent}%`] : ['run', 'download', `${percent}%, waiting for somebody who shares it`];
  return { tone, icon, says, runs, what: [res(d.facts.resolution) || release(d.facts) || d.what, d.size > 0 && size(d.size), left(time).replace('About ', '').replace('Less', 'less')].filter(Boolean).join(', ') };
}
