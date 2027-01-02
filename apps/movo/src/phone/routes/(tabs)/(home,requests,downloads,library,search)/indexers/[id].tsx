import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { problem, queries } from '@/api/client';
import { ACCESS, agoLow, cap, goalText, inTrouble, kindOf, num, secs, TROUBLE, useChange, useIndexer, useNow } from '@/api/indexers';
import type { IndexerView } from '@/api/types';
import { Bar, Button, Empty, Group, Load, Note, Page, Row, short, Switched, Tag, toast } from '@/kit';
import { SIZE, T } from '@/look';
import { useRemove } from '@/phone/indexers/useRemove';

const signedIn = (x: IndexerView) => {
  const s = x.site;
  if (x.helper) return 'Through your helper program';
  if (x.byCookie || s.way === 'cookie') return `With a cookie you pasted ${x.secretAt ? agoLow(x.secretAt) : ''}`.trim() + (s.lasts ? `. It usually lasts about ${s.lasts}` : '');
  return s.how === 'feed' ? 'Through the address of the feed' : { nothing: 'Nothing needed, it is open to everyone', key: 'With your key', login: `As ${x.signedInAs ?? 'you'}, with a password`, cookie: '' }[s.way];
};

/** One indexer: how it is, what movo uses it for, and its way in. */
export default function Indexer() {
  const { id = '' } = useLocalSearchParams<{ id: string }>(), router = useRouter(), { page, gone } = useIndexer(id);
  if (gone) return <Page title="Indexer" large><Empty icon="indexers" title="This indexer is gone" action={<Button main onPress={() => router.navigate('/indexers')}>All indexers</Button>}>It was removed.</Empty></Page>;
  return <Page title={page.data?.indexer.name ?? 'Indexer'} large onRefresh={() => queries.invalidateQueries({ queryKey: ['indexers'] })}><Load of={page}>{(p) => <One of={p.indexer} />}</Load></Page>;
}

function One({ of }: { of: IndexerView }) {
  const router = useRouter(), x = useNow(of), change = useChange(x.id), { site: s, trouble: t } = x, feed = s.how === 'feed', quiet = !!s.notReady, limit = x.cap ?? x.siteCap, edit = () => router.push({ pathname: '/sheet/connection', params: { what: 'edit', id: x.id } });
  const drop = useRemove(of, () => router.back());
  const last = () => { const was = x.when; change.mutate({ when: 'last' }, { onSuccess: () => toast(`movo asks ${short(x.name)} last from now on`, () => change.mutateAsync({ when: was })) }); };
  return (
    <>
      {x.on && t && <Note tone={TROUBLE[t.kind].tone} title={t.title} actions={t.kind === 'limit' ? x.when !== 'last' && <Button onPress={last}>Ask it only when the others find nothing</Button> : t.act && <Button main onPress={edit}>{t.act}</Button>}>{t.text}</Note>}
      {quiet && !inTrouble(x) && <Note tone="need" title="movo can't search here yet">{s.notReady}</Note>}
      {problem(change.error) && <Note tone="fail" title={problem(change.error)!} />}
      <Group>
        <Switched title={x.on ? 'movo asks it' : "movo doesn't ask it"} sub={`${kindOf(s)}, ${ACCESS[s.access]}${s.language ? `, ${s.language}` : ''}`} on={x.on} onChange={(on) => change.mutate({ on })} />
        {feed ? <Row title="movo reads it" trail={<T tone="label2">{x.everyMinutes === 60 ? 'Every hour' : `Every ${x.everyMinutes} minutes`}</T>} /> : !quiet && (
          <View accessible accessibilityLabel={limit ? `Searches today, ${num(x.askedToday)} of ${num(limit)}` : `Searches today, ${num(x.askedToday)}`} style={{ minHeight: SIZE.row, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 9 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}><T style={{ fontWeight: '600' }}>Searches today</T><T num tone="label2">{limit ? `${num(x.askedToday)} of ${num(limit)}` : num(x.askedToday)}</T></View>
            {!!limit && <Bar at={x.askedToday / limit} tone={x.askedToday >= limit ? 'need' : 'run'} />}
          </View>
        )}
        {!feed && !quiet && <Row title="Answers in" trail={<T num tone="label2">{x.milliseconds == null ? 'Not asked yet' : secs(x.milliseconds)}</T>} />}
        <Row title="Name and sign-in" sub={signedIn(x)} trail={x.on && t && t.kind !== 'limit' ? <Tag tone={TROUBLE[t.kind].tone}>{TROUBLE[t.kind].tag}</Tag> : undefined} onPress={edit} />
      </Group>
      {(s.movies || s.series) && (
        <Group head="What movo uses it for">
          {s.movies && <Switched icon="film" title="Movies" on={x.movies} disabled={x.movies && !(x.series && s.series)} onChange={(movies) => change.mutate({ movies })} />}
          {s.series && <Switched icon="tv" title="Series" on={x.series} disabled={x.series && !(x.movies && s.movies)} onChange={(series) => change.mutate({ series })} />}
        </Group>
      )}
      {s.protocol === 'torrent' && <Group head="Sharing" foot="How long movo shares, its addresses and its limit are changed in a browser."><Row icon="refresh" title="movo keeps sharing what it took" sub={`${cap(goalText(x.goal))}.${x.goal.ratio != null && x.goal.days != null ? ' Whichever comes first.' : ''}`} /></Group>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {(!t || t.kind === 'limit' || !x.on) && <Button big icon="refresh" onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'edit', id: x.id, ...(s.id === 'ncore' ? {} : { now: '1' }) } })}>Test again</Button>}
        <Button big danger icon="trash" busy={drop.busy} onPress={drop.press}>Remove</Button>
      </View>
    </>
  );
}
