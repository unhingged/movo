import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { api, problem, runs, usePerson } from '@/api/client';
import { again, useTitleAsk, useWrong } from '@/api/requests';
import { sizeOf } from '@/api/titles';
import type { TitleView } from '@/api/types';
import { Button, Group, Note, Row, toast } from '@/kit';
import { ago, gb, list, T } from '@/look';
import { WRONG } from '@/phone/requests/words';
import { out } from './top';
import { res } from './words';
import { sourcesOf } from './tells';
import { useDrop, useWindow } from './todo';

/** What has to be known before anything else: a no, or that something is wrong with it. That its files are gone the top says. */
export function Told({ of: t }: { of: TitleView }) {
  const a = useTitleAsk(t.id, true).data, w = useWrong(t.id).data, admin = runs(usePerson()), window = useWindow(t.id), at = `/wrong/${encodeURIComponent(t.id)}` as const;
  const fine = useMutation({ mutationFn: () => api('POST', `${at}/fine`), onSuccess: () => { void again(); toast('Marked as fine', () => api('POST', `${at}/not-fine`).then(again)); } });
  const here = !!w?.here, first = admin && here ? w.reports[0] : undefined;
  return (
    <>
      {a?.wasDeclined && !here && <Note tone="fail" title="This was declined">{a.declinedBecause ? `${a.boss} wrote: ${a.declinedBecause}` : `No reason was given. ${a.boss} can tell you more.`}</Note>}
      {first && <Note tone="need" title={`${list([...new Set(w!.reports.map((r) => r.by.name))])}: ${WRONG[first.kind][0].toLowerCase()}`} actions={<><Button onPress={() => window('better', { kind: first.kind })}>Find another copy</Button><Button busy={fine.isPending} onPress={() => fine.mutate()}>It's fine</Button></>}>{problem(fine.error) ?? 'movo can look for a copy without this problem.'}</Note>}
    </>
  );
}

/** For everybody who only watches: one sentence to whoever runs movo. */
export function Wrong({ id }: { id: string }) {
  const w = useWrong(id).data, window = useWindow(id);
  if (!w?.here) return null;
  return <Group art>{w.mine ? <Row icon="warn" title="You said something is wrong" sub={`${w.boss} knows about it`} /> : <Row icon="warn" title="Something is wrong with it" sub="Language, subtitles, picture or sound" onPress={() => window('wrong')} />}</Group>;
}

/** The folder of the title itself, not the one of its first season. */
const folderOf = (path: string) => path.replace(/[\\/][^\\/]+$/, '').replace(/[\\/](season|series|s|évad|specials)[ ._-]*\d*$/i, '');

/** For people who run movo: another copy, what is wrong, and away with it. */
export function Care({ of: t, season, two }: { of: TitleView; season: number; two?: boolean }) {
  const router = useRouter(), away = useDrop(), w = useWrong(t.id).data, window = useWindow(t.id), size = sizeOf(t);
  return (
    <>
      <Group art two={two} head="Looking after it" foot="Only people who run movo see this.">
        <Row icon="folder" title="Folder and tags" sub={folderOf(t.files![0]!.path)} onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'filed', id: t.id } })} />
        {w?.here && !w.busy && <Row icon="refresh" title="Find another copy" sub={`You have ${[res(w.haveResolution), gb(w.haveSize)].filter(Boolean).join(', ')}`} onPress={() => window('better', t.kind === 'series' ? { season: String(season) } : {})} />}
        {w?.here && !w.busy && <Row icon="warn" title="Something is wrong with it" sub="Language, subtitles, picture or sound" onPress={() => window('wrong', t.kind === 'series' ? { season: String(season) } : {})} />}
        <Row icon="trash" title="Remove from the library" sub={`${t.frees === 0 ? 'Frees nothing while the download app shares it' : `Frees ${gb(t.frees ?? size)}`}. Added ${ago(t.addedAt!).toLowerCase()}`} onPress={() => void away.drop(t)} />
      </Group>
      {problem(away.error) && <Note tone="fail" title="Not everything was removed">{problem(away.error)}</Note>}
    </>
  );
}

/** The words IMDb and OMDb ask for come from the server, with an address in brackets after what it belongs to. */
export function Credits({ of: t }: { of: TitleView }) {
  const all = sourcesOf(t, 'a trailer');
  if (!all.length) return null;
  const words = (text: string) => {
    const parts = [...text.matchAll(/(^|[.,] )([^(]+?) \((https:\/\/[^)\s]+)\)/g)], last = parts.at(-1);
    return <>{parts.map((m) => <Fragment key={m.index}>{m[1]}<T kind="tiny" tone="label2" accessibilityRole="link" onPress={() => out(m[3]!)} suppressHighlighting={false} style={{ textDecorationLine: 'underline' }}>{m[2]}</T></Fragment>)}{text.slice(last ? last.index + last[0].length : 0)}</>;
  };
  return <T kind="tiny" tone="label2" style={{ marginHorizontal: 4, marginBottom: 12, lineHeight: 20 }}>{all.map((x, i) => <Fragment key={i}>{i > 0 && ' '}{words(x)}</Fragment>)}</T>;
}
