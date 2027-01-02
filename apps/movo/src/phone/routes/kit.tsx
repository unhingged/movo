import { useState } from 'react';
import { View } from 'react-native';
import { ask, Bar, Button, Card, Face, Field, Frames, Group, Line, Note, Page, Poster, Row, Seg, Shelf, Status, Switched, Tag, toast } from '@/kit';
import { T } from '@/look';

const step = (state: 'asked' | 'downloading' | 'ready' | 'nothing', percent = 0) => ({ state, percent, stuck: null, holdUntil: null, paused: false });
/** Only while building: every piece of the kit on one screen. scripts/shot.sh /kit */
export default function Kit() {
  const [on, setOn] = useState(true), [v, setV] = useState<'a' | 'b' | 'c'>('a'), [t, setT] = useState('');
  return (
    <Page title="The kit">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        <Button main icon="play" onPress={() => toast('It was pressed', () => {})}>Watch</Button><Button icon="download">Take along</Button><Button round icon="info" label="About it" /><Button danger onPress={() => void ask({ title: 'Remove it?', text: 'It goes from the disk.', ok: 'Remove', danger: true })}>Remove</Button><Button main busy>Saving</Button><Button disabled>Not now</Button>
      </View>
      <Shelf head="Popular now" items={['m-129', 'm-101', 'm-102', 'm-103']} of={(x) => x}>{(x) => <Card id={x} title="Moth Season" sub="2024" onPress={() => {}} />}</Shelf>
      <Group head="Rows" foot="A sentence under it says what this does.">
        <Row icon="server" title="movo" sub="At 192.168.1.20:6686" onPress={() => {}} />
        <Row img={<Face of={{ id: 'gpneik6g345m', name: 'Robin' }} />} title="Robin" sub="Runs movo" trail="Today" />
        <Row img={<Poster id="m-129" title="Moth Season" size="s" quiet />} title="Moth Season" sub={<Line of={step('downloading', 42)} />} onPress={() => {}} />
        <Row icon="warn" tone="need" title="Disk nearly full" trail={<Tag tone="need" icon="disk">12 GB left</Tag>} />
        <Switched title="Tell me when it's here" sub="On this phone" on={on} onChange={setOn} />
        <Row title="Chosen" chosen onPress={() => {}} />
        <Row title="Remove" danger onPress={() => {}} />
      </Group>
      <Seg label="Which" items={[['a', 'All'], ['b', 'Movies'], ['c', 'Series']]} value={v} onChange={setV} />
      <View style={{ height: 20 }} />
      <View style={{ gap: 12, marginBottom: 20 }}><Frames of={step('downloading', 42)} /><Frames big of={step('downloading', 42)} /><Frames of={step('ready', 100)} /><Status of={step('asked')} /><Status of={step('nothing')} /><Bar at={0.4} /></View>
      <Note tone="need" title="movo needs you" actions={<Button>Look at it</Button>}>Two downloads wait for a check.</Note>
      <Note tone="fail" title="That didn't work">The disk is gone.</Note>
      <Field label="Address" value={t} onChange={setT} hint="192.168.1.20:6686" help="It stands in the address bar." />
      <Field label="Password" value={t} onChange={setT} secret error="This isn't right yet." />
      <T kind="big">Big</T><T kind="title">Title</T><T kind="name">Name</T><T kind="head">Head</T><T>Body</T><T kind="small" tone="label2">Small</T><T kind="tiny" tone="label3">Tiny</T>
    </Page>
  );
}
