import { useState, type ReactNode } from 'react';
import { ApiProblem } from '../api/client';
import type { PersonView, RequestState, StuckCode } from '../api/types';
import { ago, Button, Code, Copy, CopyLine, Empty, Face, Field, Frames, gb, Go, Group, Guide, here, Icon, list, Load, many, Note, Page, Poster, Row, say, Seg, Sheet, Status, Tag, Toggle, toast, useAsk, Waiting, type Step } from '../kit';
import { ICONS, type IconName } from '../kit/icons';
import './kit-page.css';

/* Every shared piece in its states, with made-up content. Only in the dev server. */
export const nora: PersonView = { id: 'nora', name: 'Nóra', email: 'nora@example.com', role: 'owner', skipsApproval: true, limit: null, via: 'movo', seenAt: null, picture: null };
const step = (state: RequestState, more: Partial<Step> = {}): Step => ({ state, percent: 0, stuck: null, holdUntil: null, paused: false, ...more });
const stuck = (code: StuckCode) => step('downloading', { percent: 34, stuck: { code, text: '', unfinished: false, missing: false } });
const tonight = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(1, 0, 0, 0); return d.toISOString(); };
const steps: Step[] = [step('asked'), step('approved'), step('searching'), step('found'), step('downloading', { percent: 41 }), step('downloading', { percent: 41, paused: true }), step('approved', { holdUntil: tonight() }), step('importing'), step('ready'), step('declined'), step('nothing'), stuck('stalled'), stuck('client'), stuck('space'), stuck('check'), stuck('sites')];
export const films: [string, string][] = [['dune', 'Dune'], ['past-lives', 'Past Lives'], ['amelie', 'Amélie'], ['severance', 'Severance'], ['no-poster', 'A film without a poster']];

const Part = ({ name, children }: { name: string; children: ReactNode }) => <section className="group" id={name}><h2>{name}</h2>{children}</section>;

export default function Kit() {
  const ask = useAsk();
  const [sheet, setSheet] = useState<'s' | 'm' | 'l' | null>(null), [name, setName] = useState(''), [quality, setQuality] = useState('tv'), [on, setOn] = useState(true), [per, setPer] = useState<'week' | 'month'>('week'), [said, setSaid] = useState('Nothing asked yet'), [busy, setBusy] = useState(false), [key, setKey] = useState('');
  const remove = async () => setSaid((await ask({ title: 'Remove Dune?', text: 'Its files are deleted from the disk. This can\'t be taken back.', ok: 'Remove', danger: true })) ? 'Removed' : 'Kept');

  return (
    <Page title="The kit" light={['dune', 0.42]} tools={<><Button round icon="refresh" label="Look again" /><Button to="/kit/motion" icon="play">Movement</Button><Button icon="plus">Add</Button></>}>
      <Part name="Buttons">
        <div className="acts">
          <Button main onClick={() => here('This name is taken', 'fail')}>Save changes</Button><Button icon="download">Get it</Button><Button plain>Not now</Button><Button danger icon="trash" onClick={() => void remove()}>Remove</Button><Button disabled>Can't yet</Button>
          <Button busy={busy} onClick={() => { setBusy(true); setTimeout(() => setBusy(false), 1500); }}>{busy ? 'Testing' : 'Test'}</Button><Button round icon="more" label="More" /><Button href="https://example.com" icon="open">Another site</Button>
        </div>
        <div className="acts"><Button main big icon="play">Open in Jellyfin</Button><Button main danger>Delete account</Button><Button main busy>Connecting</Button></div>
      </Part>

      <Part name="On top of a page">
        <div className="acts"><Button onClick={() => setSheet('s')}>Small sheet</Button><Button onClick={() => setSheet('m')}>Sheet</Button><Button onClick={() => setSheet('l')}>Large sheet</Button><Button onClick={() => void remove()}>Question</Button><Button onClick={() => toast('Past Lives was declined', () => toast('It waits again'))}>Message with Undo</Button><Copy text="http://192.168.1.20:5544" /><Button onClick={() => here('movo is up to date', 'ready')}>Check</Button></div>
        <p className="foot" id="said">{said}</p>
      </Part>

      <Part name="Where a request is">
        <div className="kit-two">{steps.map((s) => <p key={say(s).text + s.state}><Frames of={s} /><Status of={s} /></p>)}</div>
        <div className="kit-big"><Frames big of={step('downloading', { percent: 41 })} /><Frames big of={step('ready')} /><Frames big of={stuck('check')} /></div>
      </Part>

      <Group head="Rows" foot="A sentence that says what this group is about.">
        <Row icon="folder" title="Movies" sub="/media/Movies" trail={gb(1.84e12)} onClick={() => setSheet('m')} />
        <Row icon="download" tone="ready" title="qBittorrent" sub="http://192.168.1.20:8080" trail={<Tag tone="ready" icon="check">Connected</Tag>} />
        <Row icon="indexers" tone="fail" title="Northlight" sub="The key was refused" trail={<><Tag tone="fail" icon="close">Down</Tag><Button>Repair</Button></>} />
        <Row icon="bell" tone="need" title="Two titles need a look" to="/kit/requests" />
        <Row img={<Face of={nora} />} title="Nóra" sub={`Owner. ${ago(new Date(Date.now() - 240_000).toISOString())}`} />
        <Row img={<Face of={{ id: 'aron', name: 'Áron', picture: 'popcorn' }} />} title="Áron" sub="Member, with a picture" />
        <Row img={<Poster id="dune" title="Dune" size="s" quiet />} title="Dune" sub={`${gb(7.8e9)}, ${many(3, 'season')}, ${list(['4K', 'HDR', 'Hungarian'])}`} to="/kit/title/dune" />
        <Row icon="moon" title="Only at night" sub="From 1:00 to 7:00" trail={<Toggle on={on} onChange={setOn} label="Only at night" />} />
        <Row icon="lock" title="Can't be changed" trail={<Toggle on={false} onChange={() => {}} label="Can't be changed" disabled />} />
      </Group>

      <Part name="Fields">
        <Field label="Name" value={name} onChange={setName} hint="Nóra" help="What the household sees." />
        <Field label="Address" value="192.168.1.20" onChange={() => {}} mode="url" error="Nothing answers at this address. Check that qBittorrent runs." end={<Button>Test</Button>} />
        <Field label="Quality" value={quality} onChange={setQuality} options={[['small', 'Small files'], ['tv', 'Good on a TV'], ['best', 'Best there is']]} />
        <Seg label="Limit per" items={[['week', 'A week'], ['month', 'A month']]} value={per} onChange={setPer} />
      </Part>

      <Part name="Notes">
        <Note tone="ready" title="qBittorrent is connected">Version 5.3.2, and movo may write to its folder.</Note>
        <Note tone="run" title="Looking through your folders">62 of 140 so far.</Note>
        <Note tone="need" title="The disk is nearly full" actions={<Button>Make room</Button>}>21 GB is left on /media.</Note>
        <Note tone="fail" title="qBittorrent answers, but the password is wrong">Type it again, or look it up in qBittorrent under Web UI.</Note>
        <Note title="Good to know">This one is neither good nor bad.</Note>
      </Part>

      <Part name="A numbered guide">
        <Guide steps={[
          { title: 'Make an account at Resend', text: 'It is free for 100 emails a day.', link: ['Open Resend', 'https://resend.com/signup'], done: true },
          { title: 'Add these to your domain', text: <>Where you bought it, under <b>DNS</b>.</>, copy: [['Name', 'resend._domainkey'], ['Value', 'p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCB']] },
          { title: 'Paste the key here', children: <Field label="API key" value={key} onChange={setKey} type="password" hint="re_" /> },
          { title: 'Send a test', text: 'It goes to your own address.', off: true },
        ]} />
        <CopyLine label="Invite link" value="http://192.168.1.20:6686/join/K7M4" />
      </Part>

      <Part name="Posters">
        <div className="shelf">{films.map(([id, title]) => <Go key={id} className="card" data-k={`c-${id}`} to={`/kit/title/${id}`}><Poster id={id} title={title} quiet /><b>{title}</b><small>2024</small></Go>)}</div>
      </Part>

      <Part name="Nothing, waiting, wrong">
        <Empty icon="requests" title="Nobody asked for anything" action={<Button main to="/kit/discover">Find something</Button>}>When somebody does, it shows up here.</Empty>
        <Empty look="strip" icon="filter" title="Nothing fits these filters" action={<Button>Show everything</Button>}>The short strip, for filters, searches and windows.</Empty>
        {(['room', 'grey', 'film'] as const).map((look) => <div key={look} style={{ height: 560, display: 'flex', flexDirection: 'column' }}><Empty look={look} icon="requests" title={look === 'room' ? 'The round room' : look === 'grey' ? 'The same without colour' : 'A film in lines'} action={<Button main>Find something</Button>}>{look === 'room' ? 'For a page that is empty only at the beginning.' : look === 'grey' ? 'Only for the library.' : 'For Downloads, which is empty most days.'}</Empty></div>)}
        <Waiting />
        <Load of={{ data: undefined, error: new ApiProblem('offline', "movo doesn't answer. Check that it runs, then try again."), refetch: () => {} }}>{() => null}</Load>
      </Part>

      <Part name="Icons"><div className="kit-icons">{(Object.keys(ICONS) as IconName[]).map((i) => <span key={i}><Icon name={i} /><Code>{i}</Code></span>)}</div></Part>

      {sheet && <Sheet title="Invite somebody" size={sheet} onClose={() => setSheet(null)} main={{ label: 'Make a link', disabled: !name, onClick: () => { setSheet(null); } }}><Field label="Name" value={name} onChange={setName} hint="Áron" /><Seg label="Limit per" items={[['week', 'A week'], ['month', 'A month']]} value={per} onChange={setPer} /><p className="soft">The link works once, for a week.</p></Sheet>}
    </Page>
  );
}
