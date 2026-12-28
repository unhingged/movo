import { useId } from 'react';
import type { SiteField, SiteView } from '../../api/types';
import { Field, Group, Icon, list, Row, Toggle } from '../../kit';
import { cap, host } from './api';
import { At, type Test, type Typed } from './Steps';

/** The settings that are in hundreds of site files, in movo's own words: [name, more about it, its choices]. All others keep the words of their file. */
const WORDS: Record<string, [label: string, sub?: string, choices?: Record<string, string>]> = {
  sort: ['What it shows first', '', { created: 'The newest', added: 'The newest', date: 'The newest', time: 'The newest', seeders: 'The most shared', size: 'The largest', title: 'By name', name: 'By name' }],
  type: ['In which order', '', { desc: 'As usual', asc: 'Turned around' }],
  freeleech: ['Only free downloads', "Those the site doesn't count against you. movo finds less then."],
  pin: ['PIN there', 'The number you sign in with, next to your password.'],
  passkey: ['Passkey', 'A second long code on your profile page there.'],
  passan: ['Answer to the security question', 'Only if you set one there. Otherwise leave it empty.'],
  uploader: ['Only from one person', 'A name from the site. Empty means everybody.'],
  onlyupload: ['Only those where just your upload counts', "The site doesn't count what you download."],
  freeleech_50: ['Only free and half free downloads', "Those the site counts half or not at all. movo finds less then."],
  stripcyrillic: ['Leave out Cyrillic letters'],
  addrussiantotitle: ['Add RUS to every name', 'So that movo sees that they are in Russian.'],
  addrussian: ['Add RUSSIAN to every name', 'So that movo sees that they are in Russian.'],
  sonarr_compatibility: ['Add the season to the names', 'Some names there leave it out.'],
  radarr_compatibility: ['Search without the year', 'movo adds it to the names afterwards.'],
  strip_s01: ['Search without the first season', "Some names there don't say it when there is only one."],
  multilang: ['Read MULTi as one language', 'Releases with several languages say MULTi.'],
  multilanguage: ['That language'],
  vostfr: ['Count French subtitles as English'],
  single_file_release_use_filename: ['Take the name from the file', 'For releases that are one file.'],
  info_activity: ['When an account ends'],
  info_tpp: ['For more results'],
  info_2fa: ['With two-step sign-in'],
};
/** The same thing under another name. */
const SAME: [RegExp, string][] = [[/^Sort requested from site/, 'sort'], [/^Order requested from site/, 'type'], [/^Results Per Page$/i, 'info_tpp']];
/** A field in movo's words, or in those of its file. Some names there are a whole explanation, so what follows the name goes under it. */
function wordsOf(f: SiteField): [label: string, sub?: string, choices?: Record<string, string>] {
  const ours = WORDS[f.id] ?? WORDS[SAME.find(([said]) => said.test(f.label))?.[1] ?? ''];
  if (ours) return ours;
  const label = f.label.length > 116 ? f.label.replace(/\s+\S*$/, ' …') : f.label.replace(/\.$/, ''), two = label.length > 44 && /^(.{6,60}?)(?: - |, | \(|\. )(.+?)\)?$/.exec(label);
  return two ? [two[1]!, cap(two[2]!)] : [label];
}
const nameOf = (f: SiteField) => wordsOf(f)[0];
const choicesOf = (f: SiteField) => (f.choices ?? []).map((c): [string, string] => [c.id, wordsOf(f)[2]?.[c.label.toLowerCase()] ?? c.label]);
/** Notes are written by other people, and some are long. */
const short = (t: string) => (t.length <= 260 ? t : `${t.slice(0, 250).replace(/\s+\S*$/, '')} …`);

interface Props { site: SiteView; typed: Typed; set: (more: Partial<Typed>) => void; test: Test; saved?: boolean; values?: Record<string, string> | null }

const mains = (s: SiteView) => (s.fields ?? []).filter((f) => f.main && f.kind !== 'note' && f.kind !== 'switch');
const valueOf = (f: SiteField, { typed, values }: Pick<Props, 'typed' | 'values'>) => typed.fields[f.id] ?? values?.[f.id] ?? f.start ?? '';

/** How to find the key or the PIN there. It helps right where somebody looks for it. movo says itself when a code is needed. */
const clues = (s: SiteView) => (s.fields ?? []).filter((f) => f.main && f.kind === 'note' && f.id !== 'info_2fa');
export const Said = ({ site }: { site: SiteView }) => (clues(site).length === 0 ? null : (
  <div className="si-said"><b>The list says</b>{clues(site).map((f) => <p key={f.id}>{short(f.text ?? '')}</p>)}</div>
));

export const asksMore = (s: SiteView) => mains(s).length > 0;
/** Without these nobody gets in. Others are only for those who switched something on there, so they never hold the test back. */
const needed = (f: SiteField) => f.id === 'pin' || f.id === 'passkey';
/** All that this site needs to sign in, besides a name, a password, a key or a cookie, is there. */
export const told = ({ site, saved, ...p }: Pick<Props, 'site' | 'typed' | 'values' | 'saved'>) => mains(site).filter(needed).every((f) => !!valueOf(f, p).trim() || (saved && f.kind === 'secret'));
/** And nothing of it was refused. */
export const fine = (p: Pick<Props, 'site' | 'typed' | 'values' | 'saved' | 'test'>) => told(p) && !mains(p.site).some((f) => p.test.bad(f.id));

/** What a site needs to sign in, next to the name and password. */
export const Mains = ({ site, typed, set, test, saved, values }: Props) => mains(site).map((f) => {
  const secret = f.kind === 'secret';
  return (
    <At key={f.id} name={f.id}>
      <Field label={nameOf(f)} value={valueOf(f, { typed, values })} onChange={(v) => set({ fields: { ...typed.fields, [f.id]: v } })} options={f.kind === 'choice' ? choicesOf(f) : undefined} type={secret ? 'password' : 'text'} auto={secret ? 'new-password' : 'off'}
        hint={saved && secret ? 'Saved. Type a new one to replace it' : undefined} help={wordsOf(f)[1]} error={test.bad(f.id)} />
    </At>
  );
});

/** Everything else a site can be told. It is set already, so it waits behind one row. usual: the address the list says, when the site can be reached at others too. */
export function More({ site, typed, set, test, values, usual, more: open, setMore: setOpen }: Props & { usual?: string; more: boolean; setMore: (open: boolean) => void }) {
  const panel = useId();
  const said = clues(site), rest = (site.fields ?? []).filter((f) => !mains(site).includes(f) && !said.includes(f)), notes = rest.filter((f) => f.kind === 'note'), rows = rest.filter((f) => f.kind === 'choice' || f.kind === 'switch'), texts = rest.filter((f) => f.kind === 'text' || f.kind === 'secret'), addresses = usual ? site.addresses ?? [] : [];
  if (!rest.length && addresses.length < 2) return null;
  const change = (id: string) => (v: string) => set({ fields: { ...typed.fields, [id]: v } }), what = [addresses.length > 1 && 'its other addresses', rows.length + texts.length > 0 && 'what it shows', notes.length > 0 && 'notes about it'].filter((x) => x !== false);
  return (
    <>
      <div className="rows si-more si-extra">
        <button type="button" className="row" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}><span className="body"><b>More for this site</b><small>{cap(list(what))}. {rows.length > 0 || addresses.length > 1 ? 'All set already.' : ''}</small></span><Icon name={open ? 'down' : 'next'} /></button>
      </div>
      <div id={panel} hidden={!open}>
        {open && (
          <>
            {(rows.length > 0 || addresses.length > 1) && (
              <Group>
                {addresses.length > 1 && <Pick title="Address" sub="The first one is the usual one." value={typed.address || usual!} onChange={(address) => set({ address })} options={addresses.map((a) => [a, host(a)])} />}
                {rows.map((f) => (f.kind === 'switch'
                  ? <Row key={f.id} title={nameOf(f)} sub={wordsOf(f)[1]} trail={<Toggle on={valueOf(f, { typed, values }) === 'true'} onChange={(on) => change(f.id)(String(on))} label={nameOf(f)} />} />
                  : <Pick key={f.id} title={nameOf(f)} sub={wordsOf(f)[1]} value={valueOf(f, { typed, values })} onChange={change(f.id)} options={choicesOf(f)} />))}
              </Group>
            )}
            {texts.map((f) => <At key={f.id} name={f.id}><Field label={nameOf(f)} type={f.kind === 'secret' ? 'password' : 'text'} auto={f.kind === 'secret' ? 'new-password' : 'off'} value={valueOf(f, { typed, values })} onChange={change(f.id)} help={wordsOf(f)[1]} error={test.bad(f.id)} /></At>)}
            {notes.length > 0 && <Group head="Notes about this site" foot="Written by the people who keep the list, not by movo.">{notes.map((f) => <Row key={f.id} title={nameOf(f)} sub={short(f.text ?? '')} />)}</Group>}
          </>
        )}
      </div>
    </>
  );
}

const Pick = ({ title, sub, value, onChange, options }: { title: string; sub?: string; value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <label className="row si-pick">
    <span className="body"><b>{title}</b>{sub && <small>{sub}</small>}</span>
    <span className="si-sel"><select aria-label={title} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select><Icon name="updown" /></span>
  </label>
);
