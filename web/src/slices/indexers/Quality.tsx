import { useState } from 'react';
import type { OfferView, QualitySettings, TitleKind } from '../../api/types';
import { Button, Field, gb, Group, Icon, Load, Poster, Row, Seg, Toggle, useToast } from '../../kit';
import { sharp, useExample, useQuality, useQualityChange, useQualityNow } from './api';
import { LanguagesSheet, Others, OwnSheet } from './OwnQuality';
import './indexers.css';

const arrows = (e: React.KeyboardEvent<HTMLElement>) => {
  const way = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!way) return;
  e.preventDefault();
  const all = [...e.currentTarget.closest('[role="radiogroup"]')!.querySelectorAll<HTMLElement>('[role="radio"]')], next = all[(all.indexOf(e.currentTarget) + way + all.length) % all.length];
  next?.focus();
  next?.click();
};

/** What movo takes: the choice for movies and series, languages, and what that means. Settings and setup both show it, and setup leaves out what few people need. */
export const QualityBlock = ({ setup }: { setup?: boolean }) => <Load of={useQuality()}>{(q) => <Block of={q} setup={setup} />}</Load>;

function Block({ of: saved, setup }: { of: QualitySettings; setup?: boolean }) {
  const q = useQualityNow(saved);
  const [kind, setKind] = useState<TitleKind>('movie'), change = useQualityChange(), toast = useToast(), save = (c: Parameters<typeof change.mutate>[0]) => change.mutate(c, { onError: (e) => toast(e.message) });
  const key = kind === 'movie' ? 'movies' : 'series', now = q[key], usual = ['English', 'Hungarian', 'German'], shown = [...usual, ...q.languages.filter((l) => !usual.includes(l))];
  const [own, setOwn] = useState<string | null>(null), [langs, setLangs] = useState(false), from = q.all.find((x) => x.id === own) ?? q.all.find((x) => x.id === now) ?? q.all[0]!;
  const speak = (l: string) => <div key={l} className="row" data-k={`l-${l}`}><span className="body"><b>{l}</b></span><Toggle on={q.languages.includes(l)} disabled={q.languages.length === 1 && q.languages[0] === l} onChange={(on) => save(on ? { accept: l } : { drop: l })} label={l} /></div>;
  return (
    <>
      <div className="ad-seg"><Seg label="Movies or series" items={[['movie', 'Movies'], ['series', 'Series']]} value={kind} onChange={setKind} /></div>
      <div className="group">
        <div className="rows" role="radiogroup" aria-label={`Quality for ${key}`}>
          {q.all.map((x) => {
            const pick = (
              <button key={x.id} type="button" className="row ad-radio" role="radio" aria-checked={now === x.id} tabIndex={now === x.id ? 0 : -1} onKeyDown={arrows} onClick={() => save({ [key]: x.id })}>
                <span className="body"><b>{x.name}</b><small>{x.movieText}</small></span><Icon name="check" />
              </button>
            );
            return x.ready ? pick : <div key={x.id} className="ad-own" data-k={`own-${x.id}`}>{pick}<Button label={`Change ${x.name}`} onClick={() => setOwn(x.id)}>Change</Button></div>;
          })}
        </div>
        <p className="foot">Changes what movo takes from now on. Titles in the library stay as they are.</p>
      </div>
      {!setup && <Others of={q} onOwn={() => setOwn('')} />}
      <Group head="Languages you accept" foot="At least one stays on.">
        {shown.map(speak)}
        {!setup && <Row title="More languages" onClick={() => setLangs(true)} />}
        {!setup && <div className="row"><span className="body"><b>Also the language it was made in</b><small>A Korean film may come in Korean, a French one in French</small></span><Toggle on={q.original} onChange={(original) => save({ original })} label="Also the language it was made in" /></div>}
      </Group>
      {own !== null && <OwnSheet key={own} kind={kind} from={from} change={!!own} all={q} onClose={() => setOwn(null)} />}
      {langs && <LanguagesSheet of={q} usual={usual} speak={speak} onClose={() => setLangs(false)} />}
      {/* The server judges by what is saved, so a new example waits for that */}
      <Example key={kind} id={now} kind={kind} by={`${saved.languages.join()}|${saved.original}|${JSON.stringify(q.all.find((x) => x.id === now))}`} />
    </>
  );
}

/** "4K, from a streaming service, HDR" */
const label = (o: OfferView) => [sharp(o.facts.resolution), o.facts.source && { 'WEB-DL': 'from a streaming service', BluRay: 'from disc', Remux: 'untouched disc copy', CAM: 'filmed in a cinema' }[o.facts.source], o.facts.hdr && 'HDR'].filter(Boolean).join(', ');
const Why = ({ of: o }: { of: OfferView }) => (o.fits
  ? <span className="ad-yes"><Icon name="check" /><span>{o.why.map((y, i) => (i && !/^(HDR|4K|Dolby)/.test(y) ? `${y[0]!.toLowerCase()}${y.slice(1)}` : y)).join(', ') || 'Fits'}</span></span>
  : <span className="ad-no"><Icon name="close" /><span>{o.whyNot.join('. ')}</span></span>);

function Example({ id, kind, by }: { id: string; kind: TitleKind; by: string }) {
  const [title, setTitle] = useState(''), example = useExample(id, kind, title, by);
  return (
    <Load of={example}>{({ titleId, titles, offers }) => {
      const best = offers.find((o) => o.fits), no = offers.filter((o) => !o.fits).slice(0, 3);
      return (
        <section className="group ad-try">
          <h2>What movo would take</h2>
          <Field label="Try it on" value={title || titleId} onChange={setTitle} options={(titles ?? []).map((t) => [t.id, t.name])} />
          <div className="rows">
            {best ? <div className="row ad-best" data-k={`${titleId}-${best.id}`}><Poster id={titleId} title="" size="s" quiet /><span className="body"><b>{`${label(best)}, ${gb(best.size)}`}</b><Why of={best} /></span></div>
              : <div className="row"><span className="glyph need"><Icon name="warn" /></span><span className="body"><b>Nothing fits</b><small>movo would keep looking and tell you</small></span></div>}
            {no.map((o) => <div key={o.id} className="row" data-k={`${titleId}-${o.id}`}><span className="glyph"><Icon name="minus" /></span><span className="body"><b>{`${label(o)}, ${gb(o.size)}`}</b><Why of={o} /></span></div>)}
          </div>
          <p className="foot">An example with made-up releases.</p>
        </section>
      );
    }}</Load>
  );
}
