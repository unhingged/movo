import { useState } from 'react';
import { View as Box } from 'react-native';
import { useDo, useNote } from '@/api/requests';
import { problem } from '@/api/client';
import type { RequestPage } from '@/api/types';
import { Button, Face, Field, Frames, Note, Poster, Press } from '@/kit';
import { ago, CORNER, Icon, say, SIZE, T, useColours, useLarge, usePad } from '@/look';
import { whoSays } from './model';
import type { View } from './view';

/** Who asks, how it stands, and the question that goes back to them. calm: the state stands on the card below. */
export function Who({ p, me, admin, away, open, calm, sheet }: View & { calm: boolean }) {
  const c = useColours(), large = useLarge(), pad = usePad(), r = p.request, mine = r.by[0]?.id === me, st = say(r), [asks, about] = whoSays({ p, me });
  return (
    <Box style={{ gap: 16 }}>
      <Box style={{ flexDirection: large ? 'column' : 'row', gap: 18 }}>
        <Poster id={r.titleId} title={r.titleName} size="l" quiet style={{ width: 92, height: 138 }} />
        <Box style={{ flex: large ? undefined : 1, gap: 6, alignItems: 'flex-start' }}>
          <Box accessible accessibilityLabel={asks} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 }}>
            <Box style={{ flexDirection: 'row' }}>{r.by.map((x, i) => <Box key={x.id} style={i ? { marginLeft: -6, borderRadius: 13, boxShadow: `0 0 0 2px ${c.ground}` } : undefined}><Face of={x} size={26} /></Box>)}</Box>
            <T kind="strong" style={{ flexShrink: 1 }}>{asks}</T>
          </Box>
          <T tone="label2">{about}</T>
          {!!p.note && !(mine && open) && <Box style={{ paddingLeft: 12, borderLeftWidth: 2, borderColor: c.fill2 }}><T>{p.note}</T></Box>}
          {!calm && <Box accessible accessibilityLabel={st.text} style={pad ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 } : { gap: 4 }}><Box style={{ margin: -2 }}><Frames of={r} /></Box><T style={{ fontWeight: '600', color: st.tone === 'off' ? c.label2 : c[st.tone] }}>{st.text}</T></Box>}
          {admin && !away && p.questions.length > 0 && <Button icon="send" style={{ marginTop: 4 }} onPress={() => sheet('ask')}>{`Ask ${r.by[0]!.name} something`}</Button>}
        </Box>
      </Box>
      {p.talk.length > 0 && <Talk p={p} me={me} />}
      {mine && open && !admin && <Box style={{ marginBottom: -18 /* the field's own room below it */ }}><Word p={p} /></Box>}
    </Box>
  );
}

function Talk({ p, me }: { p: RequestPage; me: string }) {
  const c = useColours(), act = useDo(p.request.id), answer = (yes: boolean) => act.mutate({ act: 'answer', body: { yes } }), sent = act.isPending ? (act.variables.body as { yes: boolean }).yes : null;
  return (
    <Box style={{ borderRadius: CORNER.card(SIZE.box), backgroundColor: c.card, paddingHorizontal: 16, paddingVertical: 14, gap: 14 }}>
      {p.talk.map((q) => (
        <Box key={q.id} style={{ flexDirection: 'row', gap: 12 }}>
          <Face of={q.from} size={30} />
          <Box style={{ flex: 1, gap: 4 }}>
            <T accessibilityLabel={`${q.from.name}: ${q.text}`}>{q.text}</T>
            {q.answer !== null ? <Box style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Face of={q.to} size={24} /><T kind="small" tone="label2" style={{ flexShrink: 1 }}>{`${q.to.name}: ${q.answer ? q.yes : 'No'}`}</T></Box>
              : q.to.id === me ? <Box style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}><Button main busy={sent === true} disabled={act.isPending} onPress={() => answer(true)}>Yes</Button><Button busy={sent === false} disabled={act.isPending} onPress={() => answer(false)}>No</Button></Box>
                : <T kind="small" tone="label2">{`Waiting for ${q.to.name}`}</T>}
          </Box>
        </Box>
      ))}
      {problem(act.error) && <Note tone="fail" title={problem(act.error)!} />}
    </Box>
  );
}

/** A few words from the person who asks. */
function Word({ p }: { p: RequestPage }) {
  const save = useNote(p.request.id), [text, setText] = useState(p.note ?? ''), same = text.trim() === (p.note ?? ''), send = () => { if (!same) save.mutate(text.trim()); };
  return <Field label={`A word to ${p.boss}`} value={text} onChange={setText} hint="For movie night on Friday" error={problem(save.error, 'note') ?? problem(save.error)} go="done" onGo={send} end={<Button tight words={15} busy={save.isPending} disabled={same} onPress={send}>Save</Button>} />;
}

export function Story({ p }: View) {
  const c = useColours(), [open, setOpen] = useState(false), steps = p.request.steps;
  return (
    <Box>
      <Press label="What happened" state={{ expanded: open }} onPress={() => setOpen(!open)} round={12} style={{ alignSelf: 'flex-start' }}><Box style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: SIZE.hit, paddingHorizontal: 4 }}><T kind="head">What happened</T><Box style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><Icon name="down" size={17} tone="label2" /></Box></Box></Press>
      {open && <Box style={{ marginTop: 6, marginHorizontal: 4, gap: 12 }}>{steps.map((s, i) => <Box key={i} accessible style={{ flexDirection: 'row', gap: 12 }}><Box style={{ width: 8, height: 8, borderRadius: 8, marginTop: 7, backgroundColor: i === steps.length - 1 ? c.key : c.fill2 }} /><Box style={{ flex: 1 }}><T>{s.text}</T><T kind="small" tone="label2">{ago(s.at)}</T></Box></Box>).reverse()}</Box>}
    </Box>
  );
}
