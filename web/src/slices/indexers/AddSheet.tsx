import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { api, problem } from '../../api/client';
import type { IndexerDraft, IndexerView, SiteFileRead, SiteListView, SiteView, TestFix } from '../../api/types';
import { Button, Empty, Field, Group, Guide, Icon, list, Load, Note, Row, Seg, Sheet, Tag, type IconName } from '../../kit';
import { ACCESS, cap, EMPTY, goalText, host, iconOf, kindOf, useIndexers, useQuality, useSites } from './api';
import { Learn } from './Learn';
import { About, filled, read, secrets, SignIn, type By } from './SignIn';
import { At, BLANK, Failed, Fix, Steps, useReveal, useTest, type Typed } from './Steps';

type Way = 'list' | 'other' | 'address' | 'feed' | 'file' | 'site';
type Standard = 'newznab' | 'torznab';
interface Chosen { name: string; text: string }

const WAYS: Record<string, [text: string, icon: IconName]> = { nothing: ['Nothing to fill in', 'check'], key: ['Key', 'key'], login: ['Name and password', 'lock'], cookie: ['Cookie', 'cookie'], check: ['Browser check', 'shield'] };
const wayIn = (s: SiteView) => WAYS[s.checks ? 'check' : s.way]!;

/** Finding a site, and letting movo in. movo tests it, and saves only what works. */
export function AddSheet({ onClose, onTry }: { onClose: () => void; onTry: (id: string) => void }) {
  const [way, setWay] = useState<Way>('list'), [how, setHow] = useState<Standard>('newznab'), [site, setSite] = useState<SiteView | null>(null), [file, setFile] = useState<Chosen | null>(null);
  const [typed, setTyped] = useState(BLANK), [by, setBy] = useState<By>(''), [code, setCode] = useState(false), [unlock, setUnlock] = useState(false), [done, setDone] = useState<IndexerView | null>(null);
  // What somebody looked for stays while they look at one site and come back
  const [look, setLook] = useState(LOOK), shelf = useSites().data, listed = shelf?.list ?? null;
  const top = useRef<HTMLDivElement>(null), test = useTest(typed), set = (more: Partial<Typed>) => setTyped((f) => ({ ...f, ...more }));
  useReveal(top, test);

  const go = (to: Way, next: SiteView | null = null, from: Chosen | null = null) => {
    test.clear();
    setWay(to);
    setSite(next);
    setFile(from);
    setBy('');
    setCode(false);
    setUnlock(false);
    if (next || (to !== 'address' && to !== 'feed')) setTyped(BLANK);
  };
  const change = (to: By) => { setBy(to); test.clear(); };

  async function run(more: Partial<IndexerDraft> = {}, f = typed) {
    const draft: Partial<IndexerDraft> = way === 'address' ? { site: how, address: f.address, key: f.key } : way === 'feed' ? { site: 'feed', address: f.address } : { site: file ? 'file' : site!.id, file: file?.text ?? null, ...secrets(site!, by, f) };
    const r = await test.run('/indexers', { ...EMPTY, ...draft, unlock, ...more });
    if (r?.problem?.field === 'code') setCode(true);
    if (r?.indexer) setDone(r.indexer);
  }
  function fix(f: TestFix) {
    if (f.kind === 'cookie') return change('cookie');
    if (f.kind === 'anyWay') return void run({ anyWay: true });
    if (f.kind === 'unlock') { setUnlock(true); set({ password: '' }); return test.clear(); }
    set({ address: f.value! });
    void run({}, { ...typed, address: f.value! });
  }

  const testing = way === 'address' || way === 'feed' || !!site, sign = { typed, set, test, by, setBy: change, code, askCode: () => { setCode(true); test.setFail(null); }, onFix: fix };
  const ready = way === 'address' ? !!read(typed.address) && !!typed.key.trim() : way === 'feed' ? !!read(typed.address) : !!site && filled({ site, ...sign });
  const main = !testing || done ? undefined : { label: test.busy ? 'Testing' : test.fail ? 'Test again' : 'Test and add', onClick: () => void run(), busy: test.busy, disabled: !ready };
  const busyWith = way === 'address' || way === 'feed' ? { icon: (way === 'address' && how === 'newznab') || (way === 'feed' && /nzb|usenet/i.test(typed.address)) ? 'server' as const : 'indexers' as const, title: nameOf(typed.address, way === 'feed', shelf?.sites ?? []), sub: read(typed.address)?.host } : site && { icon: iconOf(site), title: site.name, sub: host(site.address) };
  const enter = site && (
    <>
      <SignIn site={site} {...sign} />
      <Steps of={test} />
      <Failed of={test} onFix={fix} />
      <About site={site} {...sign} />
    </>
  );

  return (
    <Sheet title="Add an indexer" size={way === 'list' && !done ? 'l' : 'm'} onClose={onClose} cancel={done ? 'Done' : 'Cancel'} main={main}>
      <div ref={top} className="si-form">
        {done ? <Added of={done} test={test} shelf={listed} onTry={onTry} /> : test.busy && busyWith ? <><Group><Row {...busyWith} /></Group><Steps of={test} /></>
          : way === 'site' && site ? (
            <>
              <Group><Row icon={iconOf(site)} title={site.name} sub={about(site, site.language === 'English')} trail={<Button onClick={() => go('list')}>Change</Button>} /></Group>
              {enter}
            </>
          ) : way === 'list' ? <Browse look={look} setLook={setLook} pick={(s) => go('site', s)} other={() => go('other')} />
          : way === 'other' ? <Other go={go} />
          : way === 'address' ? <><Address how={how} setHow={(h) => { setHow(h); test.clear(); }} {...sign} back={() => go('other')} /><Steps of={test} /><Failed of={test} onFix={fix} /></>
          : way === 'feed' ? <><Feed {...sign} back={() => go('other')} /><Steps of={test} /><Failed of={test} onFix={fix} /></>
          : <FromFile file={file} site={site} shelf={listed} back={() => go('other')} choose={(f, s) => go('file', s, f)}>{enter}</FromFile>}
      </div>
    </Sheet>
  );
}

/** The name the server will give it: the one from the list, or a word of the address. */
const nameOf = (address: string, feed: boolean, known: SiteView[]) => {
  const at = read(address);
  if (!at) return '';
  const there = known.find((s) => new URL(s.address).hostname === at.hostname && (feed || s.how === 'newznab' || s.how === 'torznab'));
  if (there) return `${there.name}${feed ? ' feed' : ''}`;
  const word = at.hostname.replace(/^(www|api|rss|feeds?)\./, '').split('.')[0]!;
  return /^[\d.]+$/.test(at.hostname) ? at.host : `${cap(word)}${feed ? ' feed' : ''}`;
};
const about = (s: SiteView, plain: boolean) => `${s.text}${plain || !s.language ? '' : `, ${s.language}`}. ${kindOf(s)}, ${ACCESS[s.access]}`;

// ---------- The list ----------

const LOOK = { q: '', language: '', only: [] as string[] };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const CHIPS = [[['m', 'Movies'], ['s', 'Series']], [['t', 'Torrents'], ['u', 'Usenet']], [['open', 'Open to everyone'], ['free', 'Free account'], ['members', 'Members only']]] as const;
/** Choosing one of these lets go of the others: no site is both. */
const TWINS: Record<string, string[]> = { u: ['t'], t: ['u'], open: ['free', 'members'], free: ['open', 'members'], members: ['open', 'free'] };
const FITS: Record<string, (s: SiteView) => boolean> = { m: (s) => s.movies, s: (s) => s.series, t: (s) => s.protocol === 'torrent', u: (s) => s.protocol === 'usenet', open: (s) => s.access === 'open', free: (s) => s.access === 'free', members: (s) => s.access === 'members' };

export const Chip = ({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: string }) => (
  <button type="button" className="si-chip" aria-pressed={on} disabled={disabled} onClick={onClick}>{on && <Icon name="check" />}<span>{children}</span></button>
);

function Browse({ look, setLook, pick, other }: { look: typeof LOOK; setLook: (l: typeof LOOK) => void; pick: (s: SiteView) => void; other: () => void }) {
  const sites = useSites(), there = useIndexers().data ?? [], home = useQuality().data?.languages ?? ['English'];
  const { language, only } = look, q = norm(look.q);
  const flip = (k: string) => setLook({ ...look, only: only.includes(k) ? only.filter((x) => x !== k) : [...only.filter((x) => !TWINS[k]?.includes(x)), k] });
  return (
    <Load of={sites}>{({ sites: known }) => {
      const words = (s: SiteView) => ` ${norm(`${s.text} ${kindOf(s)} ${s.language ?? ''} ${ACCESS[s.access]} ${WAYS[s.way]![0]} ${s.movies ? 'movies' : ''} ${s.series ? 'series' : ''}`)}`;
      const first = (s: SiteView) => (q && norm(s.name).startsWith(q) ? 0 : q && norm(s.name).includes(q) ? 1 : s.id === 'ncore' ? 2 : 3);
      const all = known.filter((s) => (!q || norm(s.name).includes(q) || words(s).includes(` ${q}`)) && (!language || s.language === language) && only.every((k) => FITS[k]!(s))).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name));
      const near = all.filter((s) => home.includes(s.language ?? '')), far = all.filter((s) => !home.includes(s.language ?? '')), languages = [...new Set(known.map((s) => s.language).filter((l): l is string => !!l))].sort();
      const one = (s: SiteView) => {
        const has = there.some((x) => x.site.id === s.id), [text, icon] = wayIn(s);
        return (
          <div key={s.id} className="si-item" data-k={`s-${s.id}`}>
            <Row className="co-pick" icon={iconOf(s)} title={<>{s.name}{s.id === 'ncore' && <> <Tag>First to be written</Tag></>}</>} sub={about(s, s.language === 'English' && home.includes('English'))} onClick={has ? undefined : () => pick(s)} trail={has ? <Tag tone="ready" icon="check">Added</Tag> : <span className="si-way"><Icon name={icon} /><span>{text}</span></span>} />
          </div>
        );
      };
      const nearBy = [...new Set(near.map((s) => s.language!))].sort((a, b) => home.indexOf(a) - home.indexOf(b));
      return (
        <>
          <div className="si-find">
            <Field label="Find a site" value={look.q} onChange={(v) => setLook({ ...look, q: v })} hint="Name, language, or what you look for" />
            <Field label="Language" value={language} onChange={(v) => setLook({ ...look, language: v })} options={[['', 'Any language'], ...languages.map((l): [string, string] => [l, l])]} />
          </div>
          <div className="si-chips" role="group" aria-label="Show only">{CHIPS.map((g) => <span key={g[0][0]}>{g.map(([k, text]) => <Chip key={k} on={only.includes(k)} onClick={() => flip(k)}>{text}</Chip>)}</span>)}</div>
          <div className="si-count"><span role="status">{all.length === known.length ? `${known.length} sites` : `${all.length} of ${known.length} sites`}</span><Button onClick={other}>It isn't in the list</Button></div>
          {near.length > 0 && <Group head={(far.length > 0 || language) && `In ${list(nearBy)}`}>{near.map(one)}</Group>}
          {far.length > 0 && <Group head={near.length > 0 && 'In other languages'}>{far.map(one)}</Group>}
          {all.length === 0 && <Empty icon="search" title="No site fits" action={<Button onClick={() => setLook(LOOK)}>Clear the filters</Button>}>Take a filter away, or add the site by its address, a feed or a site file.</Empty>}
        </>
      );
    }}</Load>
  );
}

// ---------- It isn't in the list ----------

const Crumb = ({ title, back }: { title: string; back: () => void }) => <div className="co-path"><Button round icon="back" label="Back" onClick={back} /><b>{title}</b></div>;

const Other = ({ go }: { go: (to: Way) => void }) => (
  <>
    <Crumb title="It isn't in the list" back={() => go('list')} />
    <Group foot="Try the first one first. Usenet sites nearly always have it.">
      <Row icon="link" title="By its address" sub="The site's help page mentions Newznab or Torznab. This finds the most" onClick={() => go('address')} />
      <Row icon="rss" title="An RSS feed" sub="The site has a feed of new things, but nothing to search with" onClick={() => go('feed')} />
      <Row icon="file" title="A site file" sub="You wrote down for movo how the site works" onClick={() => go('file')} />
    </Group>
  </>
);

interface FormProps { typed: Typed; set: (more: Partial<Typed>) => void; test: ReturnType<typeof useTest>; onFix: (fix: TestFix) => void; back: () => void }

function Address({ how, setHow, typed: f, set, test: t, onFix, back }: FormProps & { how: Standard; setHow: (h: Standard) => void }) {
  const usenet = how === 'newznab';
  return (
    <>
      <Crumb title="By its address" back={back} />
      <Guide steps={[
        { title: 'What does the site offer?', children: <><div className="si-seg"><Seg label="What the site offers" items={[['newznab', 'Newznab'], ['torznab', 'Torznab']]} value={how} onChange={setHow} /></div><p>{usenet ? 'Newznab is how Usenet sites let an app search them. Usenet is an old network of servers that keeps files for years, and needs a paid account with a provider.' : 'Torznab is the same idea for torrent sites. With torrents, people send each other the files.'} The site's help page says which one it has.</p></> },
        { title: 'Paste its address', done: !!read(f.address) && !t.bad('address'), children: <At name="address"><Field label="Address" value={f.address} onChange={(address) => set({ address })} mode="url" hint={usenet ? 'https://api.nzbharbor.example' : 'https://northlight.example/torznab'} help="The one the site gives to apps, without /api at the end." error={t.bad('address')} /><Fix of={t} at="address" typed={f} onFix={onFix} /></At> },
        { title: 'Paste your key', done: f.key.length > 7 && !t.bad('key'), children: <At name="key"><Field label="API key" value={f.key} onChange={(key) => set({ key })} hint="Paste it here" help="A long code that tells the site it's you. It is on your profile page there." error={t.bad('key')} /><Fix of={t} at="key" typed={f} onFix={onFix} /></At> },
      ]} />
    </>
  );
}

const Feed = ({ typed: f, set, test: t, onFix, back }: FormProps) => (
  <>
    <Crumb title="An RSS feed" back={back} />
    <p className="soft co-gap">A feed is a list of the newest things on a site. movo reads it every 15 minutes and takes what somebody asked for. It can't search it, so for older titles you need another indexer too.</p>
    <Guide steps={[
      { title: 'Find the feed on the site', text: 'Look for RSS, often on your profile page. If you can choose what goes in, pick movies and series.' },
      { title: 'Paste its address', done: !!read(f.address) && !t.bad('address'), children: <At name="address"><Field label="Address of the feed" value={f.address} onChange={(address) => set({ address })} mode="url" hint="https://patient.example/rss?key=…" help="It often holds your own key, so movo treats it like a password." error={t.bad('address')} /><Fix of={t} at="address" typed={f} onFix={onFix} /></At> },
    ]} />
  </>
);

// ---------- A site file ----------

/** Reads a site file and says what it may do. The server decides whether it is any good. */
export function useSiteFile(done: (file: Chosen, site: SiteView) => void) {
  const send = useMutation({
    mutationFn: async (from: File) => {
      const file = { name: from.name, text: await from.slice(0, 200_000).text() };
      return { file, ...(await api<SiteFileRead>('POST', '/sites/read', { text: file.text })) };
    },
    onSuccess: ({ file, site }) => { if (site) done(file, site); },
  });
  return { read: send, last: send.data?.file, error: send.data?.problem ?? problem(send.error) };
}

/** press opens the browser's own window for choosing a file. */
export function usePickFile(onFile: (f: File) => void): [press: () => void, input: ReactNode] {
  const input = useRef<HTMLInputElement>(null);
  return [() => input.current?.click(), <input key="file" ref={input} hidden type="file" accept=".txt,.yaml,.yml,text/plain" aria-label="A site file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />];
}

export const howTo = (shelf: SiteListView | null) => shelf?.write ?? '/api/sites/how';

function FromFile({ file, site, shelf, back, choose, children }: { file: Chosen | null; site: SiteView | null; shelf: SiteListView | null; back: () => void; choose: (file: Chosen, site: SiteView) => void; children: ReactNode }) {
  const { read: send, last, error } = useSiteFile(choose), [press, input] = usePickFile((f) => send.mutate(f)), at = site && host(site.address);
  if (site && file) return (
    <>
      <Crumb title="A site file" back={back} />
      <Group><Row icon="file" title={site.name} sub={`${at}. ${kindOf(site)}, ${ACCESS[site.access]}`} trail={<Button onClick={press}>Change</Button>} /></Group>
      {input}
      <h3 className="co-h">What this file may do</h3>
      <ul className="si-may">
        {([[true, `Open pages on ${at}`], [true, 'Tell movo where the name and size of a result are'], [false, 'Talk to any other address'], [false, 'Run anything, or see your files']] as const).map(([ok, text]) => <li key={text} className={ok ? 'ok' : 'no'}><Icon name={ok ? 'check' : 'close'} label={ok ? 'May' : 'May not'} /><span>{text}</span></li>)}
      </ul>
      {children}
      <pre className="mono si-text">{file.text}</pre>
    </>
  );
  if (error) return (
    <>
      <Crumb title="A site file" back={back} />
      <Note tone="fail" title="movo won't use this file" actions={<Button onClick={() => send.reset()}>Choose another file</Button>}>{error}</Note>
      {last && <pre className="mono si-text">{last.text.slice(0, 4000)}</pre>}
    </>
  );
  return (
    <>
      <Crumb title="A site file" back={back} />
      <p className="soft co-gap">A site file is a small text file in movo's own format. It says how one site works: where to sign in, where to search, and how to read the results. {shelf ? "movo's list is made of them. If a site isn't in the list yet, you can write one." : 'You can write one yourself.'}</p>
      <Group head="Choose a file" foot="It is only text. It can't run anything, and it may only talk to the one site it names.">
        <Row icon="file" title={send.isPending ? 'Reading it' : 'A file on this device'} sub="It ends in .txt" onClick={press} />
      </Group>
      {input}
      <p className="co-gap"><Button icon="open" href={howTo(shelf)}>How to write one</Button></p>
    </>
  );
}

// ---------- It works ----------

function Added({ of: x, test, shelf, onTry }: { of: IndexerView; test: ReturnType<typeof useTest>; shelf: SiteListView | null; onTry: (id: string) => void }) {
  const ok = !x.trouble, { notReady, how, rule, protocol } = x.site, feed = how === 'feed';
  return (
    <>
      {notReady ? <><Note tone="need" title={`${x.name} is added`}>movo is signed in there, but it can't search there yet. You can help with a copy of its search page.</Note><Learn of={x} said /></> : (
        <Note tone={ok ? 'ready' : 'need'} title={ok ? `${x.name} works and is added` : `${x.name} is added`} actions={ok && !feed && <Button main icon="search" onClick={() => onTry(x.id)}>Try a search</Button>}>
          {ok ? (feed ? 'movo reads it every 15 minutes from now on.' : 'movo asks it from now on. Try a search to see what it finds.') : x.trouble!.kind === 'limit' ? 'movo starts asking it after midnight.' : 'movo asks it as soon as it answers.'}
        </Note>
      )}
      <Steps of={test} />
      {ok && protocol === 'torrent' && rule && <Group><Row icon="refresh" title="movo keeps sharing what it takes from here" sub={`${cap(goalText(x.goal))}, because ${x.name} asks for it. You can change it on its page.`} /></Group>}
      {ok && how === 'file' && shelf?.offer && (
        <>
          <p className="soft co-gap">It works, so somebody else can use it too. Offer the file to movo's public list, without your name and password.</p>
          <p className="co-gap"><Button icon="open" href={shelf.offer}>Offer it to the list</Button></p>
        </>
      )}
    </>
  );
}
