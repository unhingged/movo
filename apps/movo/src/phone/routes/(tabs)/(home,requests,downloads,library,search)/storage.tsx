import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { queries, useReach } from '@/api/client';
import { useNoRoom, useNoRoomFault } from '@/api/downloads';
import { Button, Empty, Flow, Gone, Group, Page, Poster, Row, Stale } from '@/kit';
import { T } from '@/look';
import { useStock, useTitleList } from '@/phone/downloads/room';
import { Broken, Disk, DiskBones, RowBones, TitleRow } from '@/phone/downloads/Disk';
import { diskCards, footLine, LARGEST, qualityLines } from '@/phone/downloads/stock';

/** How much room there is and what takes it, what waits for some, and what takes the most. Every part comes by itself, and says so when it can't. */
export default function Storage() {
  const router = useRouter(), gone = useReach() === 'gone', stock = useStock(), { q: list, titles, all } = useTitleList(LARGEST), wait = useNoRoom(), fault = useNoRoomFault(), s = stock.data, top = titles.slice(0, 5), some = !!all?.total || !!s?.titles;
  const again = () => Promise.all([queries.invalidateQueries({ queryKey: ['library'] }), queries.invalidateQueries({ queryKey: ['clients'] }), queries.invalidateQueries({ queryKey: ['requests'] })]);
  const page = () => {
    // Nothing is known, and movo is silent: that is one thing and not three
    if (gone && !s && !all) return <Gone onAgain={() => void again()} />;
    if (s && !s.disks.some((d) => d.folders.some((f) => f.use === 'movies' || f.use === 'series'))) return <Empty icon="folder" title="No folders yet" action={<Button main big onPress={() => router.push('/browser')}>How to do that</Button>}>movo needs to know where your movies and series are. Folders are chosen in a browser.</Empty>;
    const quality = s ? qualityLines(s) : [];
    return (
      <>
        {(s || all) && <Stale at={Math.min(...[s && stock.dataUpdatedAt, all && list.dataUpdatedAt].filter((x): x is number => !!x))} onAgain={again} />}
        <View style={{ gap: 12, marginBottom: wait.length || fault ? 28 : 18 }}>
          {s ? diskCards(s).map((d) => <Disk key={d.key} of={d} />) : stock.error ? <Broken title="The disks didn't load" what="this" of={stock} /> : <DiskBones />}
        </View>
        <Flow>
          {wait.length > 0 && <Group head="Waiting for room">{wait.map((r) => <Row key={r.id} img={<Poster id={r.titleId} title={r.titleName} size="s" quiet />} title={r.titleName} sub={r.stuck!.text} onPress={() => router.push({ pathname: '/request/[id]', params: { id: r.id } })} />)}</Group>}
          {fault && <View style={{ marginBottom: 14 }}><Broken title="movo can't say what waits for room" what="your requests" of={fault} /></View>}
          {some && <View style={{ marginTop: wait.length ? -10 : 0, marginBottom: 30 }}><Button main big wide onPress={() => router.push({ pathname: '/sheet/connection', params: { what: 'room' } })}>Make room</Button></View>}
          {!all ? <View style={{ marginBottom: 28 }}><T kind="head" accessibilityRole="header" style={{ marginHorizontal: 4, marginBottom: 10 }}>Takes the most</T>{list.error ? <Broken title="The titles didn't load" what="this list" of={list} /> : <RowBones n={5} still={!s && !stock.error} />}</View>
            : !all.total ? <Group head="Takes the most"><Row icon="library" title="Nothing here yet" sub="What movo adds shows up here, the largest first." /></Group>
            : <Group head="Takes the most" foot={footLine(all)}>
                {top.map((t) => <TitleRow key={t.id} of={t} />)}
                {all.total > top.length && <Row title="Show all" trail={`${all.total.toLocaleString('en-US')} titles`} onPress={() => router.push('/storage-all')} />}
              </Group>}
          {quality.length > 0 && <Group head="By quality">{quality.map((q) => <Row key={q.key} title={q.name} sub={q.sub} trail={q.size} label={`${q.name}, ${q.size}. ${q.sub}`} />)}</Group>}
        </Flow>
      </>
    );
  };
  return <Page title="Storage" large onRefresh={again}>{page()}</Page>;
}
