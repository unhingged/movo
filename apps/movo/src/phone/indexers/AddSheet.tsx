import { useRouter } from 'expo-router';
import { useState } from 'react';
import { queries } from '@/api/client';
import { about, cap, EMPTY, goalText, host, iconOf } from '@/api/indexers';
import type { IndexerDraft, IndexerView, SiteView, TestFix } from '@/api/types';
import { Button, Field, Group, Note, Row, Seg, Sheet } from '@/kit';
import { T } from '@/look';
import { Steps } from '@/phone/parts/Steps';
import { Browse, LOOK } from './Browse';
import { BLANK, filled, read, secrets, useTest, type Typed } from './form';
import { Doing, Failed, Fix, SignIn, useLeave } from './SignIn';

type Way = 'list' | 'other' | 'address' | 'feed' | 'site';
type Standard = 'newznab' | 'torznab';

/** Finding a site, and letting movo in. movo tests it, and saves only what works. */
export function AddSheet() {
  const router = useRouter(), leave = useLeave(), [way, setWay] = useState<Way>('list'), [how, setHow] = useState<Standard>('newznab'), [site, setSite] = useState<SiteView | null>(null), [typed, setTyped] = useState<Typed>(BLANK), [code, setCode] = useState(false), [unlock, setUnlock] = useState(false), [done, setDone] = useState<IndexerView | null>(null), [look, setLook] = useState(LOOK);
  const test = useTest(typed), set = (more: Partial<Typed>) => setTyped((f) => ({ ...f, ...more }));
  const go = (to: Way, next: SiteView | null = null) => { test.clear(); setWay(to); setSite(next); setCode(false); setUnlock(false); setTyped(BLANK); };

  async function run(more: Partial<IndexerDraft> = {}, f = typed) {
    const draft: Partial<IndexerDraft> = way === 'address' ? { site: how, address: f.address.trim(), key: f.key.trim() } : way === 'feed' ? { site: 'feed', address: f.address.trim() } : { site: site!.id, ...secrets(site!, f) };
    const r = await test.run('/indexers', { ...EMPTY, ...draft, unlock, ...more });
    if (r?.problem?.field === 'code') setCode(true);
    if (r?.indexer) { setDone(r.indexer); void queries.invalidateQueries({ queryKey: ['indexers'] }); }
  }
  function fix(f: TestFix) {
    if (f.kind === 'anyWay') return void run({ anyWay: true });
    if (f.kind === 'unlock') { setUnlock(true); set({ password: '' }); return test.clear(); }
    if (!f.value) return;
    set({ address: f.value });
    void run({}, { ...typed, address: f.value });
  }
  const testing = way === 'address' || way === 'feed' || (way === 'site' && site?.way !== 'cookie'), sign = { typed, set, test, code, askCode: () => { setCode(true); test.setFail(null); }, onFix: fix };
  const ready = way === 'address' ? !!read(typed.address) && !!typed.key.trim() : way === 'feed' ? !!read(typed.address) : !!site && filled({ site, ...sign }), press = () => { if (ready && !test.busy) void run(); };
  const back = way === 'list' || test.busy ? undefined : () => go(way === 'address' || way === 'feed' ? 'other' : 'list'), usenet = how === 'newznab';

  if (done) return <Added of={done} test={test} close={() => router.back()} see={() => leave({ pathname: '/indexers/[id]', params: { id: done.id } })} />;
  return (
    <Sheet title="Add an indexer" cancel={back ? 'Back' : 'Cancel'} onCancel={back} ok={testing ? (test.busy ? 'Testing' : test.fail ? 'Again' : 'Test') : undefined} busy={test.busy} off={!ready} onOk={press}>
      {test.busy ? <><Group><Row icon={site ? iconOf(site) : way === 'feed' ? 'rss' : 'indexers'} title={site?.name ?? read(typed.address)?.host ?? 'The site'} sub={site ? host(site.address) : undefined} /></Group><Doing of={test} /></>
        : way === 'list' ? <Browse look={look} setLook={setLook} pick={(s) => (s.nameOnly ? go('other') : go('site', s))} other={() => go('other')} />
        : way === 'other' ? (
          <Group head="It isn't in the list" foot="Try the first one first. Usenet sites nearly always have it.">
            <Row icon="link" title="By its address" sub="The site mentions Newznab or Torznab, or says UNIT3D at the bottom of its pages" onPress={() => go('address')} />
            <Row icon="rss" title="An RSS feed" sub="The site has a feed of new things, but nothing to search with" onPress={() => go('feed')} />
            <Row icon="mac" title="Another way, on a computer" sub="With your account there, with a cookie, or with a site file" onPress={() => leave('/browser')} />
          </Group>
        ) : way === 'address' ? (
          <>
            <Steps steps={[
              { title: 'What does the site offer?', text: `${usenet ? 'Newznab is how Usenet sites let an app search them. Usenet is an old network of servers that keeps files for years, and needs a paid account with a provider.' : 'Torznab is the same idea for torrent sites. With torrents, people send each other the files.'} The site's help page says which one it has.`, inside: <Seg label="What the site offers" items={[['newznab', 'Newznab'], ['torznab', 'Torznab']]} value={how} onChange={(h: Standard) => { setHow(h); test.clear(); }} /> },
              { title: 'Paste its address', done: !!read(typed.address) && !test.bad('address'), inside: <><Field label="Address" auto="address" value={typed.address} onChange={(address) => set({ address })} hint={usenet ? 'https://api.nzbharbor.example' : 'https://northlight.example/torznab'} help="The one the site gives to apps, without /api at the end." error={test.bad('address')} /><Fix at="address" {...sign} /></> },
              { title: 'Paste your key', done: typed.key.length > 7 && !test.bad('key'), inside: <><Field label="API key" value={typed.key} onChange={(key) => set({ key })} hint="Paste it here" help="A long code that tells the site it's you. It is on your profile page there." error={test.bad('key')} go="go" onGo={press} /><Fix at="key" {...sign} /></> },
            ]} />
            <Doing of={test} /><Failed of={test} onFix={fix} />
          </>
        ) : way === 'feed' ? (
          <>
            <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>A feed is a list of the newest things on a site. movo reads it every 15 minutes and takes what somebody asked for. It can't search it, so for older titles you need another indexer too.</T>
            <Steps steps={[
              { title: 'Find the feed on the site', text: 'Look for RSS, often on your profile page. If you can choose what goes in, pick movies and series.' },
              { title: 'Paste its address', done: !!read(typed.address) && !test.bad('address'), inside: <><Field label="Address of the feed" auto="address" value={typed.address} onChange={(address) => set({ address })} hint="https://patient.example/rss?key=…" help="It often holds your own key, so movo treats it like a password." error={test.bad('address')} go="go" onGo={press} /><Fix at="address" {...sign} /></> },
            ]} />
            <Doing of={test} /><Failed of={test} onFix={fix} />
          </>
        ) : site && (
          <>
            <Group><Row icon={iconOf(site)} title={site.name} sub={about(site, site.language !== 'English')} /></Group>
            <Doing of={test} /><Failed of={test} onFix={fix} />
            <SignIn site={site} {...sign} go={press} />
            {site.way === 'login' && <T kind="small" tone="label2" style={{ marginHorizontal: 4 }}>Some sites show a test for people when you sign in. movo can't answer it and doesn't try. Then a cookie from a computer's browser is the way in.</T>}
          </>
        )}
    </Sheet>
  );
}

function Added({ of: x, test, close, see }: { of: IndexerView; test: ReturnType<typeof useTest>; close: () => void; see: () => void }) {
  const ok = !x.trouble, { notReady, how, rule, protocol } = x.site;
  return (
    <Sheet title="Add an indexer" cancel="Done" onCancel={close}>
      <Note tone={ok && !notReady ? 'ready' : 'need'} title={ok && !notReady ? `${x.name} works and is added` : `${x.name} is added`} actions={<Button onPress={see}>Open its page</Button>}>
        {notReady ? "movo is signed in there, but it can't search there yet." : ok ? (how === 'feed' ? 'movo reads it every 15 minutes from now on.' : 'movo asks it from now on.') : x.trouble!.kind === 'limit' ? 'movo starts asking it after midnight.' : 'movo asks it as soon as it answers.'}
      </Note>
      <Doing of={test} />
      {ok && protocol === 'torrent' && rule && <Group><Row icon="refresh" title="movo keeps sharing what it takes from here" sub={`${cap(goalText(x.goal))}, because ${x.name} asks for it.`} /></Group>}
    </Sheet>
  );
}
