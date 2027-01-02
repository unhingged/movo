import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { queries } from '@/api/client';
import { agoLow, credit, iconOf, inTrouble, kindOf, num, problem, secs, TROUBLE, useChange, useIndexers, useNow, useRefresh, useSites } from '@/api/indexers';
import type { IndexerView } from '@/api/types';
import { Button, Empty, Glyph, Group, Load, Note, Page, Press, Tag, Toggle, Tool, useBeside, WrongHere } from '@/kit';
import { T, type IconName, type Tone, useRoomy } from '@/look';
import { Acts } from '@/phone/pad/lines';

const about = (x: IndexerView) => {
  const limit = x.cap ?? x.siteCap;
  if (!x.on) return "movo doesn't ask it";
  if (x.trouble) return TROUBLE[x.trouble.kind].tag;
  if (x.site.notReady) return "Signed in, but movo can't search there yet";
  if (x.site.how === 'feed') return `Read every ${x.everyMinutes === 60 ? 'hour' : `${x.everyMinutes} minutes`}`;
  return `${num(x.askedToday)}${limit ? ` of ${num(limit)}` : ''} ${!limit && x.askedToday === 1 ? 'search' : 'searches'} today`;
};
const others = (all: IndexerView[]) => { const rest = all.filter((x) => x.on && !x.trouble && !x.site.notReady).length; return rest ? `Your other ${rest === 1 ? 'indexer keeps' : `${rest} indexers keep`} working.` : "movo can't find anything until one works."; };

/** The sites that know where releases are: how they are, on or off, and what to do when one stops. */
export default function Indexers() {
  const router = useRouter(), pad = useRoomy(), all = useIndexers(), add = () => router.push({ pathname: '/sheet/connection', params: { what: 'add' } }), edit = (id: string) => router.push({ pathname: '/sheet/connection', params: { what: 'edit', id } });
  return (
    <Page title="Indexers" large tools={!all.data?.length ? undefined : pad ? <><Button icon="search" onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'try' } })}>Try a search</Button><Button main icon="plus" label="Add an indexer" onPress={add}>Add</Button></> : <Tool icon="plus" label="Add an indexer" onPress={add} />} onRefresh={() => queries.invalidateQueries({ queryKey: ['indexers'] })}>
      <Load of={all}>{(l) => (l.length === 0 ? <Empty look="room" icon="indexers" title="No indexers yet" action={<Button main big onPress={add}>Add an indexer</Button>}>An indexer is a site that knows where releases are. movo asks all of yours at once and takes the best one.</Empty> : (
        <>
          {l.filter(inTrouble).map((x) => <Note key={x.id} tone={TROUBLE[x.trouble!.kind].tone} title={x.trouble!.title} actions={x.trouble!.act ? <Button onPress={() => edit(x.id)}>{x.trouble!.act}</Button> : undefined}>{`${x.trouble!.text} ${others(l)}`}</Note>)}
          <Group inset={58} foot="movo asks every indexer that is on, puts the answers in one list, and takes the best release for the quality you chose.">{l.map((x) => (pad ? <PadLine key={x.id} of={x} /> : <Line key={x.id} of={x} />))}</Group>
          <Fresher />
        </>
      ))}</Load>
    </Page>
  );
}

function Line({ of }: { of: IndexerView }) {
  const router = useRouter(), x = useNow(of), change = useChange(x.id), wrong = problem(change.error), bad = x.on && x.trouble, tone = bad ? TROUBLE[bad.kind].tone : 'off', sub = about(x);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 16 }}>
      <Press sink={1} round={12} label={`${x.name}, ${sub}`} onPress={() => router.push({ pathname: '/indexers/[id]', params: { id: x.id } })} style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16, paddingRight: 12, paddingVertical: 12, minHeight: 60 }}>
          <Glyph icon={iconOf(x.site)} tone={tone} />
          <View style={{ flex: 1 }}><T style={{ fontWeight: '600' }}>{x.name}</T>{wrong ? <WrongHere wrong={wrong} /> : <T kind={bad ? 'smallStrong' : 'small'} tone={bad ? (tone === 'fail' ? 'fail' : 'need') : 'label2'} num>{sub}</T>}</View>
        </View>
      </Press>
      <Toggle on={x.on} onChange={(on) => change.mutate({ on })} label={`Ask ${x.name}`} />
    </View>
  );
}

const TURN = { first: 'Asked first. ', normal: '', last: 'Asked last. ' };
const more = (x: IndexerView) => {
  const limit = x.cap ?? x.siteCap;
  if (!x.on) return "movo doesn't ask it";
  if (x.trouble) return x.trouble.note;
  if (x.site.notReady) return "Signed in, but movo can't search there yet";
  if (x.site.how === 'feed') return `New things only, read every ${x.everyMinutes === 60 ? 'hour' : `${x.everyMinutes} minutes`}`;
  return `${TURN[x.when]}${num(x.askedToday)}${limit ? ` of ${num(limit)}` : ''} ${!limit && x.askedToday === 1 ? 'search' : 'searches'} today${x.milliseconds == null ? '' : `, answers in ${secs(x.milliseconds)}`}`;
};
const state = (x: IndexerView): [Tone, IconName, string] => (!x.on ? ['off', 'pause', 'Off'] : x.trouble ? [TROUBLE[x.trouble.kind].tone, TROUBLE[x.trouble.kind].icon, TROUBLE[x.trouble.kind].tag] : x.site.notReady ? ['need', 'clock', 'Not ready'] : x.slow ? ['need', 'clock', 'Slow'] : ['ready', 'check', 'Working']);

/** On a tablet there is room for how fast it answers, and for how it is in a word. */
function PadLine({ of }: { of: IndexerView }) {
  const router = useRouter(), x = useNow(of), change = useChange(x.id), wrong = problem(change.error), [tone, icon, word] = state(x), sub = `${kindOf(x.site)}. ${more(x)}`;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 14, gap: 4 }}>
      <Press sink={1} round={12} label={`${x.name}, ${word}. ${sub}`} onPress={() => router.push({ pathname: '/indexers/[id]', params: { id: x.id } })} style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 10, paddingVertical: 9, minHeight: 60 }}>
          <Glyph icon={iconOf(x.site)} />
          <View style={{ flex: 1, minWidth: 0 }}><T style={{ fontWeight: '600' }}>{x.name}</T>{wrong ? <WrongHere wrong={wrong} /> : <T kind="tiny" tone="label2" num>{sub}</T>}</View>
          <View><Tag tone={tone} icon={icon}>{word}</Tag></View>
        </View>
      </Press>
      <Toggle on={x.on} onChange={(on) => change.mutate({ on })} label={`Ask ${x.name}`} />
    </View>
  );
}

/** The public list of sites. Without an address for one there is nothing to say. */
function Fresher() {
  const { list: shelf, sites = [] } = useSites().data ?? {}, [said, put] = useBeside(), get = useRefresh(), press = () => get.mutate(undefined, { onSuccess: (mended) => { if (!mended.length) put('The list is up to date'); } }), pad = useRoomy();
  if (!shelf) return null;
  const { at } = shelf, why = problem(get.error) ?? shelf.problem;
  if (pad) return (
    <Group>
      <Acts img={<Glyph icon="refresh" />} title={get.isPending ? 'Getting the newest list' : at ? `The list of sites was refreshed ${agoLow(at)}` : "The list of sites isn't here yet"} sub={why ?? (said || (at ? [`${num(sites.length)} sites.`, credit(shelf), 'movo gets the whole list every day, so nobody learns which sites you use.'].filter(Boolean).join(' ') : 'movo is getting it. This takes a moment.'))}>
        <Button busy={get.isPending} onPress={press}>{get.isPending ? 'Getting it' : at ? 'Get the newest list' : 'Get it now'}</Button>
      </Acts>
    </Group>
  );
  return (
    <View style={{ marginHorizontal: 4, gap: 10, alignItems: 'flex-start' }}>
      <T kind="small" tone={why ? 'need' : 'label2'}>{why ?? (said || (at ? [`The list of sites was refreshed ${agoLow(at)}. ${num(sites.length)} sites.`, credit(shelf)].filter(Boolean).join(' ') : 'movo is getting the list of sites. This takes a moment.'))}</T>
      <Button icon="refresh" busy={get.isPending} onPress={press}>{at ? 'Get the newest list' : 'Get it now'}</Button>
    </View>
  );
}
