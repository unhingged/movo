import { useMutationState, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, keep, queries } from '../../api/client';
import { runs, useMe } from '../../api/me';
import type { BackupsView, EmailStep, EmailView, HappenedView, HealthLine, HealthView, HelloView, MyNews, NotesView, NtfyStep, NtfyView, SentView, ServerView } from '../../api/types';
import { ago } from '../../kit';

const useRuns = () => runs(useMe().data?.person);
export const useOwner = () => useMe().data?.person?.role === 'owner';

export const useNotes = () => useQuery({ queryKey: ['notes'], queryFn: () => api<NotesView>('GET', '/notes'), enabled: !!useMe().data?.person });
export const useMine = () => useQuery({ queryKey: ['notify', 'mine'], queryFn: () => api<MyNews>('GET', '/notify/mine') });
export const useEmail = () => useQuery({ queryKey: ['notify', 'email'], queryFn: () => api<EmailView>('GET', '/email'), enabled: useRuns() });
export const useSent = () => useQuery({ queryKey: ['notify', 'sent'], queryFn: () => api<SentView[]>('GET', '/email/sent'), enabled: useRuns() });
export const useNtfy = () => useQuery({ queryKey: ['notify', 'ntfy'], queryFn: () => api<NtfyView>('GET', '/notify'), enabled: useRuns() });
export const useHealth = () => useQuery({ queryKey: ['health'], queryFn: () => api<HealthView>('GET', '/health'), enabled: useRuns() });
export const useBackups = () => useQuery({ queryKey: ['notify', 'backup'], queryFn: () => api<BackupsView>('GET', '/backup'), enabled: useRuns() });
/** While movo updates itself it is away for a moment, and then nothing tells this page to look again. */
export const useServer = () => useQuery({ queryKey: ['settings', 'server'], queryFn: () => api<ServerView>('GET', '/server'), enabled: useRuns(), refetchInterval: (q) => (q.state.data?.update.step ? 1000 : false) });
export const useHistory = () => useQuery({ queryKey: ['settings', 'history'], queryFn: () => api<HappenedView[]>('GET', '/server/history') });

/**
 * Changes to one thing go out one after the other, each with only what it changes. What waits for its answer lies on top of what the server said last,
 * and never in it: so the answer to the first of two doesn't take the second back, and one that is refused is gone by itself.
 */
export const oneByOne = (...mutationKey: [string, string, ...string[]]) => ({ mutationKey, scope: { id: mutationKey.slice(0, 2).join(' ') } });
export const useWaiting = <T,>(...mutationKey: string[]) => useMutationState({ filters: { mutationKey, status: 'pending' }, select: (m) => m.state.variables as T });

export const keepEmail = (now: EmailView) => keep(['notify', 'email'], now);
export const keepNtfy = (now: NtfyView) => keep(['notify', 'ntfy'], now);
export const keepServer = (now: ServerView) => keep(['settings', 'server'], now);
export const askAgain = (...keys: string[][]) => Promise.all(keys.map((queryKey) => queries.invalidateQueries({ queryKey })));

export const hello = () => api<HelloView>('GET', '/server/hello');

/** Waits until another movo answers than the one that said this, and then everything is asked again. */
export async function back(before: string) {
  for (;;) {
    await new Promise((go) => { setTimeout(go, 700); });
    const now = await hello().catch(() => null);
    if (now && now.id !== before) return queries.invalidateQueries();
  }
}

/** The sheet that is open stands in the address, so that health and other pages can lead right to it. */
export function useOpen(): [string | null, (name: string | null) => void] {
  const [at, go] = useSearchParams();
  return [at.get('open'), (name) => go(name ? { open: name } : {}, { replace: true })];
}

export const EMAIL_STEPS: EmailStep[] = ['account', 'domain', 'records', 'key', 'from'];
export const NTFY_STEPS: NtfyStep[] = ['run', 'connect', 'app', 'topic'];
export const nextOf = <T,>(steps: T[], done: T[]) => { const at = steps.findIndex((s) => !done.includes(s)); return at < 0 ? steps.length : at; };

export const unwell = (h: HealthView): HealthLine[] => h.groups.flatMap((g) => g.lines).filter((l) => l.level !== 'fine' && !l.off);

/* What each settings row says about itself */
export const useAlertsSub = () => 'What reaches the people who run movo';
export const useHealthTone = () => { const h = useHealth().data; return h && unwell(h).length ? 'need' as const : undefined; };
export const useHealthSub = () => { const h = useHealth().data; return h ? (unwell(h).length ? 'Something needs a look' : 'Everything is fine') : ''; };
export function useBackupSub() {
  const b = useBackups().data, last = b?.backups.find((x) => x.here);
  return b ? (last ? `Last copy ${ago(last.madeAt).toLowerCase()}` : 'No copy yet') : '';
}
export const useVersionSub = () => { const v = useServer().data?.version; return v ? `Version ${v}` : ''; };
export const useNewer = () => (useServer().data?.update.newer ? 1 : 0);
/** One way is enough to have it done. */
export const useReachable = () => { const e = useEmail().data, n = useNtfy().data; return (!!e && e.state !== 'off') || !!n && (n.phones.on || n.on); };

/** "14:05", "Yesterday, 03:00", "24 Dec, 03:00" */
export function when(at: string): string {
  const d = new Date(at), today = new Date(), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(today).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? time : `${days === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) })}, ${time}`;
}

/** What a message says after its first sentence, when that one is the title already. */
export const rest = (title: string, message: string) => (message.startsWith(`${title}. `) ? message.slice(title.length + 2) : message);

/** A host that means the device itself. */
export const LOCAL = /^(localhost$|127\.|\[?::1)/;

export const bare = (address: string) => address.replace(/^https?:\/\//, '');

export const MAIL = /^[^\s@,;<>]+@([a-z0-9-]+\.)+[a-z]{2,}$/i;
