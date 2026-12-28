import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiProblem, problem } from '../../api/client';
import type { IndexerDraft, IndexerView, SiteFileRead, SiteListView, SiteLooked, SiteView, TestFix } from '../../api/types';
import { Button, Field, Group, Guide, Icon, Note, Row, Seg, Sheet } from '../../kit';
import { about, ACCESS, cap, EMPTY, goalText, host, iconOf, kindOf, useSites } from './api';
import { Browse, LOOK } from './Browse';
import { Learn } from './Learn';
import { About, filled, read, secrets, SignIn, type By } from './SignIn';
import { At, BLANK, Failed, Fix, Steps, useReveal, useTest, type Typed } from './Steps';

type Way = 'list' | 'other' | 'address' | 'account' | 'feed' | 'file' | 'site';
type Standard = 'newznab' | 'torznab';
interface Chosen { name: string; text: string }


/** Finding a site, and letting movo in. movo tests it, and saves only what works. */
export function AddSheet({ onClose, onTry }: { onClose: () => void; onTry: (id: string) => void }) {
  const [way, setWay] = useState<Way>('list'), [how, setHow] = useState<Standard>('newznab'), [picked, setSite] = useState<SiteView | null>(null), [file, setFile] = useState<Chosen | null>(null);
  const [typed, setTyped] = useState(BLANK), [by, setBy] = useState<By>(''), [code, setCode] = useState(false), [more, setMore] = useState(false), [unlock, setUnlock] = useState(false), [done, setDone] = useState<IndexerView | null>(null);
  // What runs at an address: found by looking, or said by a person where the site doesn't let movo look
  const [runs, setRuns] = useState<string | null>(null), [shut, setWall] = useState<{ at: string; text: string } | null>(null), [said, setSaid] = useState('');
  // What somebody looked for stays while they look at one site and come back
  const [look, setLook] = useState(LOOK), shelf = useSites().data, listed = shelf?.list ?? null;
  const top = useRef<HTMLDivElement>(null), test = useTest(typed), set = (more: Partial<Typed>) => setTyped((f) => ({ ...f, ...more }));
  // A site of the list can have more addresses. What somebody types goes to the chosen one, and every sentence says so
  const site = picked && way === 'site' && typed.address ? { ...picked, address: typed.address } : picked;
  // Another address is another site
  const wall = shut && shut.at === typed.address ? shut.text : null;
  useReveal(top, test);

  const go = (to: Way, next: SiteView | null = null, from: Chosen | null = null) => {
    test.clear();
    setWay(to);
    setSite(next);
    setFile(from);
    // movo has just looked at a site with an account, so one that turns programs away did that already
    setBy(to === 'account' && next?.checks ? 'cookie' : '');
    setCode(false);
    setMore(false);
    setUnlock(false);
    setRuns(null);
    setWall(null);
    setSaid('');
    if (next || (to !== 'address' && to !== 'account' && to !== 'feed')) setTyped(BLANK);
  };
  const change = (to: By) => { setBy(to); test.clear(); };
  // Always the same function, so that hundreds of rows aren't drawn again at every key
  const latest = useRef(go), pick = useCallback((s: SiteView) => (s.nameOnly ? latest.current('account') : latest.current('site', s)), []);
  useEffect(() => { latest.current = go; });
  /** Before the field that has the focus goes away. */
  const away = () => top.current?.closest<HTMLElement>('.sheet')?.focus({ preventScroll: true });

  async function run(more: Partial<IndexerDraft> = {}, f = typed) {
    const draft: Partial<IndexerDraft> = way === 'address' ? { site: how, address: f.address, key: f.key } : way === 'feed' ? { site: 'feed', address: f.address } : { site: file ? 'file' : site!.id, file: file?.text ?? null, address: (way === 'site' && f.address) || null, ...secrets(site!, by, f) };
    const r = await test.run('/indexers', { ...EMPTY, ...draft, unlock, ...more });
    if (r?.problem?.field === 'code') setCode(true);
    if (r?.indexer) { away(); setDone(r.indexer); }
  }
  const see = useMutation({
    mutationFn: (address: string) => api<SiteLooked>('POST', '/sites/look', { address, program: (wall && said) || null }),
    onSuccess: ({ site: found, file: text, runs: program }, address) => {
      away();
      if (found.way === 'key') { go('address'); setHow('torznab'); set({ address }); } else go('account', found, text ? { name: `${found.name}.txt`, text } : null);
      setRuns(program);
    },
    onError: (e, address) => {
      const known = e instanceof ApiProblem ? e : null, [title = '', ...text] = (known?.message ?? problem(e)!).split('. ');
      if (known?.code === 'wall') return setWall({ at: address, text: known.message });
      test.setFail({ at: 'address', was: address, title: title.replace(/\.$/, ''), text: text.join('. '), tone: 'fail', fix: null, ask: false, stopped: false, sent: { ...typed, address } });
    },
  });
  function fix(f: TestFix) {
    if (f.kind === 'account') { const { address } = typed; go('account'); set({ address }); return see.mutate(address); }
    if (f.kind === 'cookie') return change('cookie');
    if (f.kind === 'anyWay') return void run({ anyWay: true });
    if (f.kind === 'unlock') { setUnlock(true); set({ password: '' }); return test.clear(); }
    set({ address: f.value! });
    void run({}, { ...typed, address: f.value! });
  }

  const testing = way === 'address' || way === 'feed' || !!site, sign = { typed, set, test, by, setBy: change, more, setMore, code, askCode: () => { setCode(true); test.setFail(null); }, onFix: fix, usual: way === 'site' ? picked?.address : undefined, turned: way === 'account' };
  const ready = way === 'address' ? !!read(typed.address) && !!typed.key.trim() : way === 'feed' ? !!read(typed.address) : !!site && filled({ site, ...sign });
  const main = done ? undefined : way === 'account' && !site ? { label: see.isPending ? 'Looking' : 'Look at this site', onClick: () => see.mutate(typed.address), busy: see.isPending, disabled: !read(typed.address) || (!!wall && !said) } : !testing ? undefined : { label: test.busy ? 'Testing' : test.fail ? 'Test again' : 'Test and add', onClick: () => void run(), busy: test.busy, disabled: !ready };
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
              <Group><Row icon={iconOf(site)} title={site.name} sub={about(site, site.language !== 'English')} trail={<Button onClick={() => go('list')}>Change</Button>} /></Group>
              {enter}
            </>
          ) : way === 'list' ? <Browse look={look} setLook={setLook} pick={pick} other={() => go('other')} />
          : way === 'other' ? <Other go={go} />
          : way === 'account' ? (
            <>
              <Crumb title="With your account there" back={() => go('other')} />
              {site ? <><Group><Row icon={iconOf(site)} title={site.name} sub={`${host(site.address)}. It runs ${runs}`} trail={<Button onClick={() => { const { address } = site; go('account'); set({ address }); }}>Change</Button>} /></Group>{enter}</>
                : <Account typed={typed} set={set} test={test} wall={wall} programs={shelf?.programs ?? []} said={said} say={setSaid} />}
            </>
          )
          : way === 'address' ? <><Address how={how} runs={runs} setHow={(h) => { setHow(h); test.clear(); }} {...sign} back={() => go('other')} /><Steps of={test} /><Failed of={test} onFix={fix} /></>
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
// ---------- It isn't in the list ----------

const Crumb = ({ title, back }: { title: string; back: () => void }) => <div className="co-path"><Button round icon="back" label="Back" onClick={back} /><b>{title}</b></div>;

const Other = ({ go }: { go: (to: Way) => void }) => (
  <>
    <Crumb title="It isn't in the list" back={() => go('list')} />
    <Group foot="Try the first one first. Usenet sites nearly always have it.">
      <Row icon="link" title="By its address" sub="The site mentions Newznab or Torznab, or says UNIT3D at the bottom of its pages. This finds the most" onClick={() => go('address')} />
      <Row icon="lock" title="With your account there" sub="A torrent site you sign in to. movo sees by itself whether it can read it" onClick={() => go('account')} />
      <Row icon="rss" title="An RSS feed" sub="The site has a feed of new things, but nothing to search with" onClick={() => go('feed')} />
      <Row icon="file" title="A site file" sub="You wrote down for movo how the site works" onClick={() => go('file')} />
    </Group>
  </>
);

interface FormProps { typed: Typed; set: (more: Partial<Typed>) => void; test: ReturnType<typeof useTest>; onFix: (fix: TestFix) => void; back: () => void }

function Address({ how, setHow, runs, typed: f, set, test: t, onFix, back }: FormProps & { how: Standard; setHow: (h: Standard) => void; runs: string | null }) {
  const usenet = how === 'newznab';
  return (
    <>
      <Crumb title="By its address" back={back} />
      {runs && <Note title={`It runs ${runs}`}>It has a key for apps, so movo doesn't need your password. The key is under your profile there, Settings, API keys.</Note>}
      <Guide steps={[
        ...runs ? [] : [{ title: 'What does the site offer?', children: <><div className="si-seg"><Seg label="What the site offers" items={[['newznab', 'Newznab'], ['torznab', 'Torznab']]} value={how} onChange={setHow} /></div><p>{usenet ? 'Newznab is how Usenet sites let an app search them. Usenet is an old network of servers that keeps files for years, and needs a paid account with a provider.' : 'Torznab is the same idea for torrent sites. With torrents, people send each other the files.'} The site's help page says which one it has.</p><p>Some torrent sites say UNIT3D at the bottom of their pages. There it doesn't matter which one you choose: the address is the one you open in your browser, and the key is under your profile, Settings, API keys.</p></> }],
        { title: 'Paste its address', done: !!read(f.address) && !t.bad('address'), children: <At name="address"><Field label="Address" value={f.address} onChange={(address) => set({ address })} mode="url" hint={usenet ? 'https://api.nzbharbor.example' : 'https://northlight.example/torznab'} help={runs ? 'The one you open in your browser.' : 'The one the site gives to apps, without /api at the end.'} error={t.bad('address')} /><Fix of={t} at="address" typed={f} onFix={onFix} /></At> },
        { title: 'Paste your key', done: f.key.length > 7 && !t.bad('key'), children: <At name="key"><Field label="API key" value={f.key} onChange={(key) => set({ key })} hint="Paste it here" help="A long code that tells the site it's you. It is on your profile page there." error={t.bad('key')} /><Fix of={t} at="key" typed={f} onFix={onFix} /></At> },
      ]} />
    </>
  );
}

/** A site that runs a program many others run too. movo looks first, so a password goes only to a page it knows. */
const Account = ({ typed: f, set, test: t, wall, programs, said, say }: Pick<FormProps, 'typed' | 'set' | 'test'> & { wall: string | null; programs: string[]; said: string; say: (program: string) => void }) => (
  <>
    <p className="soft co-gap">Many torrent sites run the same few programs. movo looks which one it is, and sends nothing you typed before that.</p>
    <Guide steps={[
      { title: 'Paste its address', done: !!read(f.address) && !t.bad('address'), children: <At name="address"><Field label="Address" value={f.address} onChange={(address) => set({ address })} mode="url" hint="https://quay.example" help="The one you open in your browser." error={t.bad('address')} /></At> },
      ...wall ? [{ title: 'Say what runs there', text: wall, done: !!said, children: <Field label="It runs" value={said} onChange={say} options={[['', 'Choose one'], ...[...programs, 'UNIT3D'].map((p): [string, string] => [p, p])]} /> }] : [],
    ]} />
  </>
);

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
      <p className="soft co-gap">A site file is a small text file in movo's own format. It says how one site works: where to sign in, where to search, and how to read the results. {shelf ? "If a site isn't in the list yet, you can write one." : 'You can write one yourself.'}</p>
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
