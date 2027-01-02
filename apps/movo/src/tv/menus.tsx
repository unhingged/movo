/* What opens on the page of a title: the menu behind More, the seasons, and everything about the copy. After prototype/title/tv.js. */
import { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { usePlayTitle } from '@/api/play';
import { useWrong } from '@/api/requests';
import { useMute } from '@/api/subs';
import { sizeOf, useTitleView } from '@/api/titles';
import type { SeasonView, TitleView } from '@/api/types';
import { ago, gb } from '@/look';
import { held } from '@/phone/find/answer';
import { useSpecs } from '@/phone/find/facts';
import { markOf } from '@/phone/find/season';
import { seasonTitle } from '@/phone/find/tells';
import { res } from '@/phone/find/words';
import { turnSays } from './facts';
import { frame } from './stage/keep';
import { Group, Row, usePlace } from './stage/lists';
import { Item, openPop, Rule, then } from './stage/Pop';
import { C, pt } from './stage/pt';
import { openSheet, Sheet } from './stage/Sheet';
import { W } from './stage/W';
import { useDrop, useMark, useSubsLine, useTodo } from './todo';
import { openBetter, openSubs, openWrong } from './ways';

/** What somebody needs once in a while. It opens at the button. */
export const openMore = (from: () => unknown, id: string, name: string) => openPop(from, () => <More id={id} name={name} />, 19);
function More({ id, name }: { id: string; name: string }) {
  const todo = useTodo(id, name, useTitleView(id).data);
  return <>{todo.more.map((x, i) => <Item key={x.key} first={!i} title={x.label} label={x.say} sub={x.sub} need={x.need} icon={x.icon} danger={x.danger} on={x.on} toggle={x.on !== undefined} onPress={x.stays ? x.onPress : then(x.onPress)} />)}</>;
}

/** A whole season as watched, and back. It opens at the season's name. A TV has no message with a button in it, so once it is done the same line takes it back, right where one is. */
export const openSeason = (from: () => unknown, t: TitleView, season: SeasonView) => openPop(from, () => <Whole of={t} season={season} />, 0);
function Whole({ of: t, season: s }: { of: TitleView; season: SeasonView }) {
  const p = usePlayTitle(t.id, held(t)).data, mark = useMark(t.id, p), all = markOf(p, s.number), [did, setDid] = useState<{ said: string; back: () => Promise<void> } | null>(null), waits = useRef(false);
  const does = () => { if (waits.current || !all) return; waits.current = true; void mark.put(!all.done, s.number, null).then((back) => { setDid({ said: all.said, back }); AccessibilityInfo.announceForAccessibility(`${all.said}. Undo`); }, mark.bad).finally(() => { waits.current = false; }); };
  // Two lines high from the start, so it doesn't grow when it says what was done
  return <View style={{ minHeight: pt(48), justifyContent: 'center' }}>{did ? <Item first title="Undo" sub={did.said} icon="undo" onPress={then(() => void did.back().catch(mark.bad))} /> : all && <Item first title={turnSays(all)} icon="check" onPress={does} />}</View>;
}

/** What there is of it, with what each word means, and what can be done about it. */
export const openCopy = (id: string) => void openSheet(() => <Copy id={id} />);
function Copy({ id }: { id: string }) { const t = useTitleView(id).data; return t ? <Parts of={t} /> : <Sheet title="Your copy" close="Done" reads>{null}</Sheet>; }
function Parts({ of: t }: { of: TitleView }) {
  const admin = runs(usePerson()), specs = useSpecs(t), subs = useSubsLine(t.id), w = useWrong(t.id).data, away = useDrop(), free = !!w?.here && !w.busy, to = (does: () => void) => () => { frame.shut(); does(); }, has = !!subs || (free && (admin || !w!.mine)) || (admin && !!t.files?.length);
  return (
    <Sheet title="Your copy" close="Done" reads={!has}>
      <Group style={{ marginBottom: pt(22) }}>{(specs?.cells ?? []).map(([k, v, s]) => <Part key={k} name={k} about={s}>{v}</Part>)}</Group>
      {subs && <Group style={{ marginBottom: pt(18) }}><Row first icon="captions" title={subs.head} sub={subs.sub || 'All languages, and what can be done about them'} onPress={to(() => openSubs(t.id, subs.to))} /></Group>}
      {w?.here && <Group foot={admin ? 'Only people who run movo see all of this.' : undefined}>
        {admin && free && <Row key="better" first={!subs} icon="refresh" title="Find another copy" sub={`You have ${[res(w.haveResolution), gb(w.haveSize)].filter(Boolean).join(', ')}`} onPress={to(() => openBetter(t.id))} />}
        {w.mine && !admin ? <Row key="said" icon="warn" title="You said something is wrong" sub={`${w.boss} knows about it`} /> : free && <Row key="wrong" first={!subs && !admin} icon="warn" title="Something is wrong with it" sub="Language, subtitles, picture or sound" onPress={to(() => openWrong(t.id))} />}
        {admin && !!t.files?.length && <Row key="drop" icon="trash" title="Remove from the library" sub={`${t.frees === 0 ? 'Frees nothing while the download app shares it' : `Frees ${gb(t.frees ?? sizeOf(t))}`}. Added ${ago(t.addedAt!).toLowerCase()}`} danger onPress={to(() => void away.drop(t))} />}
      </Group>}
    </Sheet>
  );
}
function Part({ name, about, children }: { name: string; about: string; children: string }) {
  const { i } = usePlace();
  return <View accessible accessibilityLabel={`${name}: ${children}. ${about}`} style={{ minHeight: pt(62), flexDirection: 'row', alignItems: 'center', paddingHorizontal: pt(18), paddingVertical: pt(9) }}>{i > 0 && <View style={{ position: 'absolute', left: pt(14), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />}<W size={14.5} high={19} weight="500" tone="label2" style={{ width: pt(104) }}>{name}</W><View style={{ flex: 1 }}><W size={12.5} high={16} weight="600">{children}</W>{about !== '' && <W size={11.5} high={15} weight="500" tone="label2">{about}</W>}</View></View>;
}
