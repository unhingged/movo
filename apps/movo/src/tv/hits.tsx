import type { ReactNode } from 'react';
import { View } from 'react-native';
import { runs, usePerson } from '@/api/client';
import type { Credit, MakerView, TitleCard } from '@/api/types';
import { many } from '@/look';
import type { Shown } from '@/phone/find/finding';
import { here } from '@/phone/find/words';
import { One as Somebody } from './folk';
import { openPage, openPerson } from './go';
import { B } from './stage/B';
import { Far, NamedCover } from './stage/Cover';
import { usePlace } from './stage/lists';
import { C, pt } from './stage/pt';
import { Calm } from './stage/Room';
import { Shelf } from './stage/Shelf';
import { Sign } from './stage/Sign';
import { ROW } from './stage/sizes';
import { Spot } from './stage/Spot';
import { useInk, useOn, W } from './stage/W';
import { openAsk } from './ways';

const knownFor = (p: MakerView) => p.knownFor.replace(/, (?=[^,]*$)/, ' and ');

/** A picture and words that open the page, and one button beside them. */
export function Beside({ label, img, title, sub, state, at, trail, half, tall = 14, arrow, even, first, hint = 'Opens its page', opens, onPress, onPlay }: { label: string; opens?: string; hint?: string; /** Over and under the picture */ tall?: number; arrow?: boolean; /** The arrow gets as much room as a round button, so nothing moves when it takes its place */ even?: boolean; img: ReactNode; title: string; sub: string; state?: ReactNode; at?: number; /** The button. Without one there is the arrow */ trail?: ReactNode; /** The words are as wide as the picture */ half?: boolean; first?: boolean; onPress: () => void; onPlay?: () => void }) {
  const { i } = usePlace();
  return (
    <Calm>
      {i > 0 && <View pointerEvents="none" style={{ position: 'absolute', left: pt(18), right: 0, top: 0, height: pt(0.5), backgroundColor: C.sep }} />}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Spot look="hit" round={pt(13)} first={first} label={label} hint={hint} opens={opens} onPress={onPress} onPlay={onPlay} style={{ flex: 1 }} inner={{ flexDirection: 'row', alignItems: 'center', gap: pt(16), paddingVertical: pt(tall), paddingHorizontal: pt(18) }}>
          <Words {...{ img, title, sub, state, at, half, even, arrow: arrow ?? !trail }} />
        </Spot>
        {trail && <View style={half ? { marginLeft: pt(8), marginRight: pt(16) } : { marginRight: pt(14) }}>{trail}</View>}
      </View>
    </Calm>
  );
}
function Words({ img, title, sub, state, at, half, even, arrow }: { img: ReactNode; title: string; sub: string; state?: ReactNode; at?: number; half?: boolean; even?: boolean; arrow: boolean }) {
  const c = useInk(), on = useOn();
  return (
    <>
      {img}
      <View style={{ minWidth: 0, ...(half ? { width: pt(211) } : { flex: 1 }) }}>
        <W size={14.5} high={19} weight="600" numberOfLines={2}>{title}</W>
        {sub !== '' && <W size={11.5} high={15} weight="500" tone="label2" num numberOfLines={3}>{sub}</W>}
        {state}
        {!!at && <View style={{ marginTop: pt(9) }}><Far at={at} ground={c.fill2} ink={on ? '#111316' : C.label} /></View>}
      </View>
      {arrow && <View style={even && { marginLeft: pt(27) }}><Sign name="next" size={16} tone="label3" bold={2.4} /></View>}
    </>
  );
}

/** The button for something that isn't here: whoever runs movo gets it, a member asks for it, and a viewer has none. */
export function AskFor({ of: t, season, press, high, size, wide }: { of: TitleCard; season?: number | null; press?: () => void; high?: number; size?: number; wide?: boolean }) {
  const me = usePerson(), admin = runs(me);
  if (me.role === 'viewer') return null;
  return <B high={high} size={size} pad={wide ? 12 : undefined} icon={admin ? 'download' : 'plus'} label={`${admin ? 'Get' : 'Ask for'} ${t.name}${season ? `, season ${season}` : ''}`} onPress={() => { press?.(); openAsk(t.id, season ? [season] : undefined); }}>{admin ? 'Get' : 'Ask'}</B>;
}
/** What can be watched comes first, then what somebody can ask for, and after that the people and what they are in. Every part is a row, and its covers have their names: whoever searches looks for one of them. */
export function Results({ of: s, q, press, onName }: { of: Shown; q: string; press: (t: TitleCard) => void; onName: () => void }) {
  const had = new Set(s.titles.map((t) => t.id)), via = s.with.map((w) => w.title).filter((t) => !had.has(t.id)), people = s.exactly ? [] : s.people.slice(0, 11);
  return (
    <View accessibilityLiveRegion="polite">
      <Found plain head="To watch now" of={s.titles.filter(here)} press={press} />
      <Found head="Not here yet" of={s.titles.filter((t) => !here(t))} press={press} />
      {s.called && <W size={12.5} high={16} weight="500" tone="label2" style={{ marginTop: pt(-14), marginBottom: pt(ROW.after) }}>{`${s.titles[0]?.name ?? q} is also called ${s.called}.`}</W>}
      <Shelf head="People" items={people} of={(p) => String(p.id)} width={130} high={130} foot={22}>{(p) => <Somebody of={{ id: p.id, name: p.name, as: p.titles != null ? many(p.titles, 'title') : p.knownFor ? `Known for ${knownFor(p)}` : '' } as Credit} onPress={() => { onName(); openPerson(p); }} />}</Shelf>
      <Found head={s.exactly ? `With ${s.exactly}` : 'With them in it'} of={via} press={press} />
      <Found head="More titles" of={s.more} press={press} />
    </View>
  );
}
/** So much the names under the covers need. */
export const NAMED = 39;
const Found = ({ head, of, plain, press }: { head: string; of: TitleCard[]; /** All of them are here */ plain?: boolean; press: (t: TitleCard) => void }) => <Shelf head={head} items={of} of={(t) => t.id} width={130}>{(t) => <NamedCover of={t} width={130} plain={plain} onPress={() => { press(t); openPage(t.id); }} />}</Shelf>;
/** What comes nearest when nothing matches. */
export const Nearest = ({ of, press }: { of: TitleCard[]; press: (t: TitleCard) => void }) => <Found head="The nearest titles" of={of} press={press} />;
