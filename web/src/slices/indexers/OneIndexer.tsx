import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { IndexerPage, IndexerView, ShareHow } from '../../api/types';
import { Button, Code, Empty, Group, Icon, Load, Note, Page, Row, Tag, Toggle, useToast } from '../../kit';
import { Chip } from './AddSheet';
import { ACCESS, agoLow, cap, days, goalText, host, kindOf, num, secs, TROUBLE, useChange, useIndexer, useNow } from './api';
import { Learn } from './Learn';
import { StateTag, useSheets } from './List';
import './indexers.css';

export default function OneIndexer() {
  const { id = '' } = useParams(), { page, gone } = useIndexer(id), go = useNavigate();
  const sheets = useSheets({ gone: () => void go('/indexers', { replace: true }) }), x = page.data?.indexer;
  if (gone) return <Page title="Indexer"><Empty icon="indexers" title="This indexer is gone" action={<Button to="/indexers">All indexers</Button>}>It was removed.</Empty></Page>;
  return (
    <Page title={x?.name ?? 'Indexer'} tools={x && x.on && !x.trouble && !x.site.notReady && x.site.how !== 'feed' && <Button icon="search" onClick={() => sheets.open({ is: 'try', id })}>Try a search</Button>}>
      <Load of={page}>{(p) => <One of={p} sheets={sheets} />}</Load>
      {sheets.sheets}
    </Page>
  );
}

const DAYS = [3, 7, 14, 30, 60], CATEGORIES = { movies: [['SD', 2030], ['HD', 2040], ['4K', 2045], ['Discs', 2050]], series: [['SD', 5030], ['HD', 5040], ['4K', 5045], ['Animation', 5070], ['Documentaries', 5080]] } as const;
const signedIn = (x: IndexerView) => {
  const s = x.site;
  if (x.helper) return 'Through your helper program';
  if (x.byCookie || s.way === 'cookie') return `With a cookie you pasted ${x.secretAt ? agoLow(x.secretAt) : ''}`.trim() + (s.lasts ? `. It usually lasts about ${s.lasts}` : '');
  return s.how === 'feed' ? 'Through the address of the feed' : { nothing: 'Nothing needed, it is open to everyone', key: 'With your key', login: `As ${x.signedInAs ?? 'you'}, with a password`, cookie: '' }[s.way];
};

function One({ of: { indexer, days: week, copy }, sheets }: { of: IndexerPage; sheets: ReturnType<typeof useSheets> }) {
  const x = useNow(indexer), change = useChange(x.id), set = (c: Parameters<typeof change.mutate>[0]) => change.mutate(c), toast = useToast(), panel = useId(), [more, setMore] = useState(false);
  const { site: s, trouble: t } = x, feed = s.how === 'feed', standard = s.how === 'newznab' || s.how === 'torznab', quiet = !!s.notReady, limit = x.cap ?? x.siteCap, own = x.share === 'own', rule = s.rule;
  const last = () => { const was = x.when; change.mutate({ when: 'last' }, { onSuccess: () => toast(`movo asks ${x.name} last from now on`, () => set({ when: was })) }); };
  const away = x.otherAddresses;

  return (
    <>
      {x.on && t && <Note tone={TROUBLE[t.kind].tone} title={t.title} actions={t.kind === 'limit' ? x.when !== 'last' && <Button onClick={last}>Ask it only when the others find nothing</Button> : t.act && <Button main onClick={() => sheets.act(x)}>{t.act}</Button>}>{t.text}</Note>}
      {quiet && <Learn of={x} copy={copy} />}

      <Group>
        <Row title="State" sub={`${kindOf(s)}, ${ACCESS[s.access]}${s.language ? `, ${s.language}` : ''}`} trail={<><StateTag of={x} /><Toggle on={x.on} onChange={(on) => set({ on })} label={`Ask ${x.name}`} /></>} />
        {feed ? <Pick k="every" title="How often movo reads it" sub="New things show up here first, so often is good." value={x.everyMinutes} onChange={(v) => set({ everyMinutes: Number(v) })} options={[[15, 'Every 15 minutes'], [30, 'Every 30 minutes'], [60, 'Every hour']]} />
          : !quiet && <Row title="Answers in" trail={<span className="num">{x.milliseconds == null ? 'Not asked yet' : secs(x.milliseconds)}</span>} />}
        {!feed && !quiet && (
          <div className="row si-used" data-k="used">
            <span className="body"><b>Searches today</b>{limit && <span className="si-meter" role="meter" aria-label="Searches used today" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(x.askedToday, limit)}><i style={{ width: `${Math.min(100, (x.askedToday / limit) * 100)}%` }} /></span>}</span>
            <span className="trail num">{limit ? `${num(x.askedToday)} of ${num(limit)} used` : `${num(x.askedToday)}, no limit known`}</span>
          </div>
        )}
        <Row title="Name and sign-in" sub={signedIn(x)} onClick={() => sheets.open({ is: 'edit', id: x.id })} />
      </Group>

      {!quiet && <Week days={week} />}

      <Group head="What movo uses it for">
        {s.movies && <Row icon="film" title="Movies" trail={<Toggle on={x.movies} disabled={x.movies && !(x.series && s.series)} onChange={(movies) => set({ movies })} label={`Use ${x.name} for movies`} />} />}
        {s.series && <Row icon="tv" title="Series" trail={<Toggle on={x.series} disabled={x.series && !(x.movies && s.movies)} onChange={(series) => set({ series })} label={`Use ${x.name} for series`} />} />}
        <Pick k="first" title="When to ask it" value={x.when} onChange={(when) => set({ when: when as IndexerView['when'] })} options={[['first', 'Before the others'], ['normal', 'With the others'], ['last', 'If the others find nothing']]} />
      </Group>

      {s.protocol === 'torrent' && (
        <Group head="Sharing" foot={`With torrents, people get the file from each other, so you pass on what you took. ${rule ? `${x.name} asks its members for it: ${asks(rule)}. Who stops too early can lose the account.` : 'No rule is known for this one, so movo uses a polite default.'} movo removes nothing before that.`}>
          <Pick k="least" title="Fewest people sharing" sub="With fewer, a download may never finish." value={x.leastSeeds} onChange={(v) => set({ leastSeeds: Number(v) })} options={with_([1, 2, 5, 10, 20], x.leastSeeds).map((n) => [n, String(n)])} />
          <Pick k="share" title="How long movo shares afterwards" sub={`${cap(goalText(x.goal))}.${x.goal.ratio != null && x.goal.days != null ? ' Whichever comes first.' : ''}`} value={x.share} onChange={(share) => set({ share: share as ShareHow })} options={[['site', rule ? 'As the site asks' : 'The usual'], ['longer', 'Longer'], ['own', 'My own numbers']]} />
          {own && <Pick k="ratio" title="How much to give back" sub="Ratio 1 is as much as you took." value={x.goal.ratio ?? 1} onChange={(v) => set({ own: { ratio: Number(v) } })} options={with_([1, 1.5, 2, 3], x.goal.ratio).map((n) => [n, `Ratio ${n}`])} />}
          {own && <Pick k="days" title="Or for how long" value={x.goal.days ?? 14} onChange={(v) => set({ own: { days: Number(v) } })} options={with_(DAYS, x.goal.days).map((n) => [n, days(n)])} />}
        </Group>
      )}

      <div className="rows si-more">
        <button type="button" className="row" aria-expanded={more} aria-controls={panel} onClick={() => setMore(!more)}><span className="body"><b>More</b><small>{feed || quiet ? 'Its address' : `Addresses, your own limit${standard ? ', categories' : ''}, proxy`}</small></span><Icon name={more ? 'down' : 'next'} /></button>
      </div>
      <div id={panel} hidden={!more}>
        {more && (
          <>
            <Group head="Addresses" foot={away.length ? `The others come from ${s.how === 'file' ? 'the site file' : 'the list'}. If the first stops answering, movo asks you before it uses another.` : ['ncore', 'archive', 'newznab', 'torznab', 'feed', 'file'].includes(s.id) ? 'If the site sends movo to a new address, movo asks you before it uses it.' : 'If the site moves, the new address comes with the list, and movo asks you before it uses it.'}>
              <Row title={<Code>{host(x.address)}</Code>} trail={<Tag tone="ready" icon="check">In use</Tag>} />
              {away.map((a) => <Row key={a} title={<Code>{host(a)}</Code>} trail={<Button onClick={() => sheets.open({ is: 'edit', id: x.id, to: a })}>Use this one</Button>} />)}
            </Group>
            {!feed && !quiet && (
              <Group>
                <Pick k="cap" title="Stop after" sub={x.siteCap ? 'Useful when another app uses the same account.' : 'movo knows of no limit at this site.'} value={x.cap ?? ''} onChange={(v) => set(v ? { cap: Number(v) } : { noCap: true })}
                  options={[['', x.siteCap ? `The site's own limit, ${num(x.siteCap)}` : 'No limit'], ...with_([100, 250, 500].filter((n) => !x.siteCap || n < x.siteCap), x.cap).reverse().map((n): [number, string] => [n, `${num(n)} searches a day`])]} />
                <Row title="Proxy" sub={x.proxy ? `${x.proxy.kind === 'http' ? 'HTTP' : 'SOCKS5'}, ${x.proxy.address}` : 'None. movo talks to the site directly'} onClick={() => sheets.open({ is: 'proxy', id: x.id })} />
              </Group>
            )}
            {standard && <Categories of={x} set={set} />}
          </>
        )}
      </div>

      <div className="acts co-gap si-end">
        {(!t || t.kind === 'limit' || !x.on) && <Button icon="refresh" onClick={() => sheets.open({ is: 'edit', id: x.id, now: s.id !== 'ncore' })}>Test again</Button>}
        <Button danger icon="trash" onClick={() => void sheets.drop(x)}>Remove</Button>
      </div>
    </>
  );
}

const asks = ({ ratio, days: d }: { ratio: number | null; days: number | null }) => [ratio != null && `ratio ${ratio}`, d != null && days(d)].filter(Boolean).join(', or ');
const with_ = (all: number[], one: number | null) => (one == null || all.includes(one) ? all : [...all, one]).sort((a, b) => a - b);

function Pick({ k, title, sub, value, onChange, options }: { k: string; title: string; sub?: ReactNode; value: string | number; onChange: (v: string) => void; options: [string | number, string][] }) {
  return (
    <label className="row si-pick" data-k={`p-${k}`}>
      <span className="body"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      <span className="si-sel"><select aria-label={title} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select><Icon name="updown" /></span>
    </label>
  );
}

function Categories({ of: x, set }: { of: IndexerView; set: (c: { skip: number } | { use: number }) => void }) {
  const kinds = [['movies', 'Movies'], ['series', 'Series']] as const;
  return (
    <section className="group">
      <h2>Categories</h2>
      {kinds.filter(([k]) => x.site[k] && x[k]).map(([k, name]) => {
        const all = CATEGORIES[k], on = all.filter(([, id]) => !x.skippedCategories.includes(id));
        return (
          <div key={k} className="si-cats" role="group" aria-label={name}>
            <b>{name}</b>
            {all.map(([text, id]) => {
              const yes = !x.skippedCategories.includes(id);
              return <Chip key={id} on={yes} disabled={yes && on.length < 2} onClick={() => set(yes ? { skip: id } : { use: id })}>{text}</Chip>;
            })}
          </div>
        );
      })}
      <p className="foot">All are on, unless you turn one off. The quality you chose decides what movo takes, so this only saves searches.</p>
    </section>
  );
}

function Week({ days: all }: { days: IndexerPage['days'] }) {
  const name = (day: string, long = false) => new Date(`${day}T12:00`).toLocaleDateString('en-GB', { weekday: long ? 'long' : 'short' });
  const kinds = [['Searches', 'times movo asked it', all.map((d) => d.asked)], ['Found', 'releases it came up with', all.map((d) => d.found)], ['Taken', 'releases movo chose', all.map((d) => d.taken)]] as const;
  return (
    <section className="group">
      <h2>The last 7 days</h2>
      <div className="si-week">
        {kinds.map(([title, sub, v]) => {
          const top = Math.max(...v, 1), peak = v.indexOf(Math.max(...v));
          return (
            <figure key={title} aria-hidden="true">
              <figcaption><b className="num">{num(v.reduce((a, b) => a + b, 0))}</b><span>{title}</span><small>{sub}</small></figcaption>
              <div className="si-bars">
                {v.map((n, i) => <span key={all[i]!.day} title={`${name(all[i]!.day, true)}: ${num(n)}`}><em>{i === v.length - 1 || i === peak ? num(n) : ''}</em><i style={{ '--v': `${Math.round((n / top) * 100)}%` } as CSSProperties} /><small>{i === v.length - 1 ? 'Today' : name(all[i]!.day).slice(0, 2)}</small></span>)}
              </div>
            </figure>
          );
        })}
        <table className="si-gone">
          <caption>The last 7 days</caption>
          <thead><tr><th scope="col">Day</th>{kinds.map(([title]) => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{all.map((d) => <tr key={d.day}><th scope="row">{name(d.day, true)}</th><td>{num(d.asked)}</td><td>{num(d.found)}</td><td>{num(d.taken)}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
