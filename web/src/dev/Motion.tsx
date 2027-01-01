import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { RequestState } from '../api/types';
import { Button, Field, Frames, Group, Icon, Page, Poster, Row, say, Seg, Sheet, Toggle, useAsk, useToast } from '../kit';

/* The prototype's screen "See how movo moves", with the same moments, to compare the two (npm run frame). */
const LIST = ['arrival', 'past-lives', 'whiplash', 'la-la-land', 'parasite'], WALL = ['coco', 'her', 'amelie', 'interstellar', 'get-out', 'paddington-2'];
const STEPS: [RequestState, number?][] = [['approved'], ['searching'], ['found'], ['downloading', 8], ['downloading', 31], ['downloading', 56], ['downloading', 79], ['downloading', 96], ['importing'], ['ready']];
const NAMES: Record<string, string> = { arrival: 'Arrival', 'past-lives': 'Past Lives', whiplash: 'Whiplash', 'la-la-land': 'La La Land', parasite: 'Parasite', coco: 'Coco', her: 'Her', amelie: 'Amélie', interstellar: 'Interstellar', 'get-out': 'Get Out', 'paddington-2': 'Paddington 2' };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), drawn = () => new Promise((r) => requestAnimationFrame(r)), here = () => [...document.querySelectorAll('.mo-wall')].some((n) => !n.closest('.mo-fx'));

export default function Motion() {
  const navigate = useNavigate(), ask = useAsk(), toast = useToast(), turn = useRef(0);
  const [at, setAt] = useState<[RequestState, number?]>(['asked']), [list, setList] = useState(LIST), [ok, setOk] = useState<string[]>([]), [sheet, setSheet] = useState(false), [test, setTest] = useState<'busy' | 'ok'>(), [on, setOn] = useState(false), [tick, setTick] = useState(false), [seg, setSeg] = useState('day'), [bad, setBad] = useState(false), [wall, setWall] = useState(WALL.length);
  const r = { id: 'mo-show', titleId: 'dune', state: at[0], percent: at[1] ?? 0, stuck: null, holdUntil: null, paused: false };
  // Its time begins when the other page is there: a slow computer needs a while until it has drawn it
  const home = async (path: string, ms: number) => { void navigate(path); do await drawn(); while (here()); await drawn(); await wait(ms); void navigate(-1); };
  const play: Record<string, () => unknown> = {
    fly: () => home('/kit/title/dune', 1500), tabs: () => home('/kit/library', 1100), shelf: () => home('/kit/discover', 1700), sheet: () => setSheet(true), toast: () => toast('This is a message'),
    alert: () => ask({ title: 'Remove Dune?', text: 'Nothing is removed. This only shows how a question arrives.', ok: 'Remove', danger: true }),
    ready: async () => { const mine = ++turn.current; setAt(['asked']); for (const s of STEPS) { await wait(420); if (turn.current === mine) setAt(s); } },
    wait: async () => { setTest('busy'); await wait(1300); setTest('ok'); }, wrong: () => setBad(true), mix: () => setList([list[3], list[0], list[4], list[2], list[1]].filter((x) => x !== undefined)),
    less: () => setList(list.length < 5 ? [...list.slice(0, 1), LIST.find((x) => !list.includes(x))!, ...list.slice(1)] : list.filter((_, i) => i !== 1)),
    wall: async () => { setWall(0); for (let i = 0; i < WALL.length; i++) { await wait(i ? 170 : 240); setWall(i + 1); } },
  };
  // A function and not a piece of its own: that would be a new one with every change, and its button too
  const button = (k: string, label: string, text = 'Play') => <Button icon="play" label={`${text}: ${label}`} onClick={() => void play[k]!()}>{text}</Button>;
  const line = (k: string, icon: 'library' | 'discover' | 'more' | 'warn' | 'info', title: string, sub: string) => <Row k={`mo-${k}`} icon={icon} title={title} sub={sub} trail={button(k, title)} />;
  const want = (done: boolean): ReactNode[] => ([['past-lives', 'Past Lives'], ['arrival', 'Arrival']] as const).filter(([id]) => ok.includes(id) === done).map(([id, t]) => <Row key={id} k={`mo-a-${id}`} img={<Poster id={id} title={t} size="s" quiet />} title={t} sub={done ? 'Approved' : 'Áron asks for it'} trail={!done && <Button tick icon="check" label={`Approve ${t}`} onClick={() => setOk([...ok, id])}>Approve</Button>} />);

  return (
    <Page title="How movo moves" light={['dune', 0.7]} back={false}>
      <Group><Row title="Less movement" sub="What people get who have asked their device to reduce motion" trail={<Toggle on={false} onChange={() => {}} label="Less movement" />} /><Row title="Play slowly" sub="Four times slower, to look closely" trail={<Toggle on={false} onChange={() => {}} label="Play slowly" />} /></Group>
      <Group head="From page to page">
        <Row k="mo-fly" img={<Poster id="dune" title="Dune" size="s" quiet />} title="The poster comes along" sub="It flies to its place on the title page, and home again on the way back" trail={button('fly', 'The poster comes along')} />
        {line('tabs', 'library', 'Changing sections', 'One page fades through to the other')}
        {line('shelf', 'discover', 'Seeing Discover for the first time', 'Posters come in one after another. Only the first time')}
      </Group>
      <section className="group" data-k="g-frames"><h2>Five frames</h2><div className="mo-card"><Frames big of={r} /><p><span>{say(r).text}</span>{button('ready', 'Asked until ready')}</p></div><p className="foot">Light goes through the frame movo is working on. When it's ready, light runs through all five, once.</p></section>
      <Group head="On top of a page">{line('sheet', 'more', 'A sheet', 'Comes on a spring, leaves faster')}{line('alert', 'warn', 'A question', "For what can't be taken back")}{line('toast', 'info', 'A message', 'Comes, waits and goes by itself')}</Group>
      <Group head="Approving" k="mo-wait">{ok.length < 2 ? want(false) : <Row k="mo-none" title="Nothing waits" trail={<Button onClick={() => setOk([])}>Put them back</Button>} />}</Group>
      {ok.length > 0 && <Group head="On its way" k="mo-way">{want(true)}</Group>}
      <section className="group" data-k="g-list"><h2>Lists</h2><div className="mo-list">{list.map((id) => <div key={id} className="card" data-k={`mo-l-${id}`}><Poster id={id} title={NAMES[id]!} quiet /></div>)}</div><div className="acts">{button('mix', 'the list in another order', 'Reorder')}{button('less', 'one poster', list.length < 5 ? 'Bring one back' : 'Take one away')}</div><p className="foot">Move the pointer over a poster. It leans towards you and catches the light.</p></section>
      <Group head="Small answers">
        <Row k="mo-wait" title="A button that waits" sub={test === 'ok' ? 'It turned into a tick' : 'It shows progress, then a tick'} trail={test === 'busy' ? <Button busy>Testing</Button> : button('wait', 'A button that waits', test === 'ok' ? 'Test again' : 'Test')} />
        <Row title="A switch" trail={<Toggle on={on} onChange={setOn} label="A switch" />} />
        <button type="button" className="row" role="checkbox" aria-checked={tick} onClick={() => setTick(!tick)}><span className="body"><b>A tick</b></span><span className="me-tick" aria-hidden="true">{tick && <Icon name="check" />}</span></button>
      </Group>
      <Seg label="A choice" items={[['day', 'Day'], ['week', 'Week'], ['month', 'Month']]} value={seg} onChange={setSeg} />
      <div className="mo-wrong"><Field label="An entry that is wrong" value="192.168.1" onChange={() => {}} error={bad ? "This address isn't complete. It needs four numbers." : undefined} />{button('wrong', 'An entry that is wrong', 'Check')}</div>
      <section className="group" data-k="g-wall"><h2>Setup's wall</h2><div className="mo-wall">{WALL.map((id, i) => <span key={id} data-k={`mo-w${i}`}>{i < wall && <Poster id={id} title={NAMES[id]!} quiet />}</span>)}</div><div className="acts">{button('wall', "Setup's wall")}</div><p className="foot">While movo reads the folders, each empty frame turns into a film it found.</p></section>
      {sheet && <Sheet size="s" title="A sheet" onClose={() => setSheet(false)}><p className="soft no-lead">It rises on a spring and leaves faster than it came. In a narrow window it comes from the bottom, and you can pull it down.</p></Sheet>}
    </Page>
  );
}
