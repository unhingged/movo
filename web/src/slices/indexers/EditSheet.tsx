import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api, queries } from '../../api/client';
import type { IndexerView, TestFix } from '../../api/types';
import { Button, Code, Field, Group, Icon, many, Note, Row, Sheet, useToast } from '../../kit';
import { usePickFile, useSiteFile } from './AddSheet';
import { EMPTY, host, iconOf, triesAgain, TROUBLE } from './api';
import { Learn } from './Learn';
import { About, digits, filled, read, secrets, SignIn, type By } from './SignIn';
import { At, BLANK, Failed, Fix, Steps, useReveal, useTest, type Typed } from './Steps';

interface EditProps {
  of: IndexerView;
  onClose: () => void;
  onRemove: () => void;
  onTry: () => void;
  onReport: () => void;
  /** Another address of the same site, which somebody chose on its page. */
  to?: string;
  /** Tests at once with what is saved. */
  now?: boolean;
}

/** One indexer's way in: the key, password, cookie or address, and what to do when it stops. */
export function EditSheet({ of: x, onClose, onRemove, onTry, onReport, to, now }: EditProps) {
  const s = x.site, t = x.trouble?.kind === 'limit' ? null : x.trouble, standard = s.how === 'newznab' || s.how === 'torznab', feed = s.how === 'feed', was: By = x.helper ? 'helper' : x.byCookie && s.way !== 'cookie' ? 'cookie' : '';
  // When it works the trouble is over, and what the sheet was for stays in view until it closes
  const [renew, setRenew] = useState(t?.kind === 'code'), [asked] = useState(t?.kind), move = to ?? x.trouble?.movedTo ?? null;
  const [typed, setTyped] = useState<Typed>({ ...BLANK, name: x.name, address: x.address, user: x.signedInAs ?? '', helper: x.helper ?? '' }), [by, setBy] = useState<By>(was), [code, setCode] = useState(renew), [more, setMore] = useState(false), [unlock, setUnlock] = useState(false), [file, setFile] = useState<string | null>(null), [fine, setFine] = useState(false);
  const top = useRef<HTMLDivElement>(null), test = useTest(typed), toast = useToast(), set = (more: Partial<Typed>) => setTyped((f) => ({ ...f, ...more }));
  useReveal(top, test);

  const sign = { site: s, typed, set, test, by, setBy: (b: By) => { setBy(b); setRenew(false); test.clear(); }, more, setMore, code, renew, saved: true, values: x.fields, askCode: () => { setCode(true); test.setFail(null); }, onFix: fix };
  const secret = !!(typed.key || typed.password || digits(typed.code) || typed.cookie), told = s.fields?.some((f) => typed.fields[f.id] !== undefined && typed.fields[f.id] !== (x.fields?.[f.id] ?? f.start ?? '')), other = !move && typed.address !== x.address, need = !!t && ['key', 'cookie', 'code', 'locked', 'signIn'].includes(t.kind) && !feed || by !== was;
  const again = feed && t?.kind === 'key', repair = !!t?.repair, unread = t?.kind === 'page' && !repair, own = s.how === 'file';
  const ok = !!typed.name.trim() && !!read(typed.address) && (secret || need ? filled(sign) : !!move || other || told || !!file || typed.name !== x.name || triesAgain(x));
  const tests = secret || need || !!move || other || told || !!file || !!t;

  async function run(more: { unlock?: boolean } = {}, f = typed) {
    const typedNow = !!(f.key || f.password || digits(f.code) || f.cookie) || by !== was, way = secrets(s, by, f);
    const r = await test.run(`/indexers/${x.id}/test`, { ...EMPTY, name: f.name, address: move ?? (f.address !== x.address ? f.address : null), file, fields: told ? f.fields : null, ...(typedNow ? { ...way, user: way.password ? way.user : null } : {}), unlock, ...more });
    if (r?.problem?.field === 'code') setCode(true);
    if (r?.indexer) setFine(true);
  }
  const mend = async () => { if ((await test.run(`/indexers/${x.id}/repair`, {}))?.indexer) setFine(true); };
  const save = useMutation({ mutationFn: () => api('PATCH', `/indexers/${x.id}`, { name: typed.name }), onSuccess: async () => { await queries.invalidateQueries({ queryKey: ['indexers'] }); toast(`${typed.name.trim()} saved`); onClose(); }, onError: (e) => toast(e.message) });
  function fix(f: TestFix) {
    if (f.kind === 'cookie') return sign.setBy('cookie');
    if (f.kind === 'unlock') { setUnlock(true); set({ password: '' }); return test.clear(); }
    if (f.kind !== 'address') return;
    set({ address: f.value! });
    void run({}, { ...typed, address: f.value! });
  }
  // A tick later, so that a sheet that is drawn twice (as React does while somebody works on movo) tests once
  useEffect(() => { if (!now) return; const wait = setTimeout(() => void run(), 0); return () => clearTimeout(wait); }, []);

  const picked = useSiteFile((f) => setFile(f.text)), [press, input] = usePickFile((f) => picked.read.mutate(f));
  const main = fine ? undefined : repair && !move ? { label: test.busy ? 'Looking' : 'Look for a repair', onClick: () => void mend(), busy: test.busy }
    : !ok && !need && !again && !test.busy ? undefined : { label: test.busy ? 'Testing' : move && !secret ? 'Test and use it' : tests ? 'Test and save' : 'Save', onClick: () => (tests ? void run() : save.mutate()), busy: test.busy || save.isPending, disabled: !ok };
  const drop = <Button danger icon="trash" onClick={onRemove}>Remove</Button>, about = t && !(asked === 'moved' && to) && <Note tone={TROUBLE[t.kind].tone} title={t.title}>{t.text}</Note>;

  return (
    <Sheet title={x.name} onClose={onClose} cancel={main ? 'Cancel' : 'Done'} main={main}>
      <div ref={top} className="si-form">
        {test.busy ? <><Group><Row icon={iconOf(s)} title={x.name} sub={host(move ?? typed.address)} /></Group><Steps of={test} /></> : fine ? (
          <>
            <Note tone="ready" title={`${x.name} works`} actions={!feed && !s.notReady && <Button icon="search" onClick={onTry}>Try a search</Button>}>{s.notReady ? "movo is signed in there. It can't search there yet." : feed ? 'movo reads it again from now on.' : 'movo asks it again from now on.'}</Note>
            <Steps of={test} />
          </>
        ) : move ? (
          <>
            {about}
            <div className="si-move"><div><small>Until now</small><Code>{host(x.address)}</Code></div><Icon name="next" /><div className="on"><small>New</small><Code>{host(move)}</Code></div></div>
            <p className="soft co-gap">{own ? 'The new address comes from its site file.' : /^The list/.test(t?.text ?? '') || to ? 'The new address comes from the list of sites, which other people keep.' : `${x.name} itself sent movo there.`} {s.way !== 'nothing' && "movo hasn't sent your sign-in there yet. "}{s.way === 'nothing' ? 'movo tests it first.' : "movo tests it first, with the sign-in it already has. If you aren't sure, look at the site yourself before you do this."}</p>
            <p className="co-gap"><Button icon="open" href={move}>Open the new address</Button></p>
            <Steps of={test} />
            <Failed of={test} onFix={fix} />
          </>
        ) : repair ? (
          <>
            {about}
            <p className="soft co-gap">A repair comes with the list of sites, not with a new version of movo.{s.alike > 0 && ` ${many(s.alike, 'other site')} in the list ${s.alike === 1 ? 'runs' : 'run'} the same program, so one repair mends them all.`}</p>
            <Steps of={test} />
            <Failed of={test} />
            <div className="acts co-gap"><Button icon="send" onClick={onReport}>Report it</Button>{drop}</div>
          </>
        ) : (
          <>
            {about}
            {s.notReady && !t && <Learn of={x} />}
            <SignIn {...sign} />
            <Steps of={test} />
            <Failed of={test} onFix={fix} />
            <About {...sign} />
            {own && (
              <div className="si-about">
                <h3>A better site file</h3>
                <p>{file ? 'movo read it. Test and save to use it.' : 'When the site changes, its file has to change too. Your sign-in stays.'}</p>
                {picked.error && <p role="alert">{picked.error}</p>}
                <div className="acts"><Button icon="file" busy={picked.read.isPending} onClick={press}>Choose a file</Button></div>
                {input}
              </div>
            )}
            {(standard || feed) && <At name="address"><Field label="Address" mode="url" value={typed.address} onChange={(address) => set({ address })} error={test.bad('address')} /><Fix of={test} at="address" typed={typed} onFix={fix} /></At>}
            <Field label="Name in movo" value={typed.name} onChange={(name) => set({ name })} />
            <div className="acts co-gap">{unread ? <Button icon="send" onClick={onReport}>Report it</Button> : !t && <Button icon="refresh" onClick={() => void run()}>Test again</Button>}{drop}</div>
          </>
        )}
      </div>
    </Sheet>
  );
}
