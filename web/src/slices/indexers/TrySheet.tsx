import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import type { IndexerView, OfferView, TitleKind, TryResult } from '../../api/types';
import { Button, Empty, Field, Group, Icon, list, many, Note, Poster, Row, Sheet, Tag } from '../../kit';
import { useTyped } from '../catalogue/api';
import { facts, secs, useIndexers, useQuality } from './api';
import { Asking } from './Steps';

/** id: as the catalogue has it, or one of the films Internet Archive is known for. */
interface Pick { id: string; kind: TitleKind; name: string; year: number | null; hasPoster?: boolean }

const FREE: Pick[] = [{ id: 'free-1', kind: 'movie', name: 'Night of the Living Dead', year: 1968 }, { id: 'free-2', kind: 'movie', name: 'Nosferatu', year: 1922 }, { id: 'free-3', kind: 'movie', name: 'His Girl Friday', year: 1940 }];
const IDEAS: Pick[] = [{ id: 'm-329865', kind: 'movie', name: 'Arrival', year: 2016 }, { id: 'm-438631', kind: 'movie', name: 'Dune', year: 2021 }, { id: 'm-666277', kind: 'movie', name: 'Past Lives', year: 2023 }, { id: 's-95480', kind: 'series', name: 'Slow Horses', year: 2022 }];
const isFree = (t: Pick) => t.id.startsWith('free-'), fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** A search that downloads nothing, and says for each release why movo would take it or not. */
export function TrySheet({ only, onClose, onAdd }: { only?: IndexerView; onClose: () => void; onAdd: () => void }) {
  const all = useIndexers().data ?? [], quality = useQuality().data;
  const [title, setTitle] = useState<Pick | null>(null), [text, setText] = useState(''), [season, setSeason] = useState('1');
  // One that is down is asked too: this is a good moment to find out
  const can = (only ? [only] : all).filter((x) => x.on && !x.site.notReady && x.site.how !== 'feed' && (!x.trouble || x.trouble.kind === 'down')), films = can.some((x) => x.site.id === 'archive'), archive = can.length === 1 && films;

  const send = (more: object) => api<TryResult>('POST', '/search/try', { titleId: title!.id, qualityId: null, season: title!.kind === 'series' ? Number(season) : null, indexerId: only?.id ?? null, offers: null, ...more });
  const run = useMutation({ mutationFn: (of: { title: Pick; season: string; quality: string | null }) => send({ titleId: of.title.id, qualityId: of.quality, season: of.title.kind === 'series' ? Number(of.season) : null }) });
  // Another quality asks nobody again: the server judges the same releases once more
  const judge = useMutation({ mutationFn: (qualityId: string) => send({ qualityId, offers: run.data!.offers }) });
  const chosen = judge.variables ?? run.data?.qualityId ?? '', find = (t: Pick, s = '1') => { judge.reset(); setTitle(t); setText(t.name); setSeason(s); run.mutate({ title: t, season: s, quality: chosen || null }); };

  const q = fold(text).trim(), open = !!q && text !== title?.name, { words: settled, setWords, found, fresh } = useTyped(open ? text : '');
  const known = films ? FREE.filter((t) => fold(t.name).includes(q)) : [], same = (a: Pick, b: Pick) => a.name === b.name && a.year === b.year;
  const matches: Pick[] = [...known, ...(settled ? found.data?.titles ?? [] : []).filter((t) => !known.some((k) => same(k, t)))].slice(0, 5);

  const now = judge.data ?? run.data, offers = now?.offers ?? [], good = offers.filter((o) => o.fits), no = offers.filter((o) => !o.fits), [best, ...more] = good;
  const search = <Field label="Movie or series" value={text} onChange={setText} onEnter={(words) => { if (!open) return; if (known.length || fresh) { if (matches[0]) find(matches[0]); } else setWords(words); }} hint="Type a title" />;

  return (
    <Sheet title={only ? `Try ${only.name}` : 'Try a search'} size="l" onClose={onClose} cancel="Done">
      {!can.length ? (
        <Empty look="strip" icon="indexers" title="No indexer to ask" action={!only?.site.notReady && <Button main onClick={onAdd}>Add an indexer</Button>}>{only?.site.notReady ?? (all.length ? 'All of them are off or not working.' : 'Add one first.')}</Empty>
      ) : open ? (
        <>
          {search}
          {matches.length > 0 ? <Group>{matches.map((t) => <Row key={t.id} icon="film" img={isFree(t) ? undefined : <Poster id={t.id} title={t.name} size="s" quiet none={!t.hasPoster} />} title={t.name} sub={[t.year, t.kind === 'series' ? 'series' : 'movie'].filter(Boolean).join(', ')} onClick={() => find(t)} />)}</Group>
            : found.error ? <Note tone="need" title="The search didn't work">{problem(found.error)}</Note>
            : settled && !found.isFetching && <p className="soft co-gap">Nothing by that name. Try {only?.site.id === 'archive' ? 'Nosferatu' : 'Arrival or Slow Horses'}.</p>}
        </>
      ) : !title ? (
        <>
          {search}
          <div className="acts co-gap" role="group" aria-label="Suggestions">{(only?.site.id === 'archive' ? FREE : IDEAS).map((t) => <Button key={t.id} onClick={() => find(t)}>{t.name}</Button>)}</div>
          <p className="soft">Nothing is downloaded. movo only shows what it would do.</p>
        </>
      ) : run.isPending ? <>{search}<Asking>Asking {list(can.map((x) => x.name))}</Asking></> : run.error || !now ? <>{search}<Note tone="fail" title="The search didn't work" actions={<Button onClick={() => find(title, season)}>Try again</Button>}>{problem(run.error)}</Note></> : (
        <>
          {search}
          <div className="co-opts">
            <Field label="Choose for" value={chosen} onChange={(id) => judge.mutate(id)} options={(quality?.all ?? []).map((x) => [x.id, `${x.name}: ${x.movieText}`])} />
            {now.seasons.length > 0 && <Field label="Season" value={season} onChange={(s) => find(title, s)} options={now.seasons.map((n) => [String(n), `Season ${n}`])} />}
          </div>
          {judge.error && <Note tone="fail" title={problem(judge.error)} />}
          <p className="co-asked">{run.data!.asked.map((x) => <span key={x.id}><Tag tone={x.problem ? 'need' : x.results ? 'ready' : 'off'} icon={x.problem ? 'warn' : x.results ? 'check' : 'minus'}>{x.name}: {x.problem ? 'no answer' : many(x.results, 'result')}</Tag> <small>{x.problem ?? secs(x.milliseconds)}</small></span>)}</p>
          {run.data!.notAsked.length > 0 && <p className="soft co-gap">Not asked: {list(run.data!.notAsked.map((x) => `${x.name} (${x.why})`))}.</p>}
          {best ? (
            <section className="co-best">
              <h3><Icon name="checkcircle" />movo would take this one</h3>
              <code className="mono">{best.name}</code><small>{facts(best)}</small>
              <ul>{best.why.map((y) => <li key={y}><Icon name="check" />{y}</li>)}</ul>
            </section>
          ) : offers.length ? <Note tone="need" title={`${offers.length} found, none good enough`}>movo would look again every few hours. Another quality above changes what fits.</Note>
            : <Note tone="need" title={`Nothing for ${title.name}`}>{archive ? 'Internet Archive only has films that are free to share, such as Nosferatu.' : isFree(title) ? 'Only Internet Archive has it.' : 'Another indexer may have it.'}</Note>}
          {more.length > 0 && <Releases head="Good enough too, in this order" of={more} />}
          {no.length > 0 && <Releases head="Refused, and why" of={no} />}
        </>
      )}
    </Sheet>
  );
}

const Releases = ({ head, of }: { head: string; of: OfferView[] }) => {
  const [most, setMost] = useState(20);
  return (
    <>
      <h3 className="co-h">{head}</h3>
      <ul className="co-rel">
        {of.slice(0, most).map((o) => (
          <li key={o.id} data-k={o.id}>
            <code className="mono">{o.name}</code><small>{facts(o)}</small>
            {o.whyNot.length > 0 && <small className="co-no"><Icon name="close" />{o.whyNot.join('. ')}</small>}
          </li>
        ))}
      </ul>
      {of.length > most && <p className="co-gap"><Button onClick={() => setMost(of.length)}>{`Show all ${of.length}`}</Button></p>}
    </>
  );
};
