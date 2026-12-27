import type { OfferView } from '../../api/types';
import { Button, gb, Icon, many, Row } from '../../kit';
import type { View } from './view';
import { covers, label, named, part, refused, same, sound, unlike } from './words';

/** Worth showing next to the one there is: not from a cinema, sharp enough, and in a language this house uses. */
const good = (o: OfferView, house: string[]) => o.facts.source !== 'CAM' && (o.facts.resolution ?? 0) > 720 && (!o.facts.languages.length || o.facts.languages.some((l) => house.includes(l)));

/** Another release, a link, or a file that is here already. A release that is pressed shows in the result before it's taken. */
export function Ways({ p, admin, open, now, pick, choose, sheet }: View) {
  const r = p.request, all = p.offers, ready = r.state === 'ready';
  if (!admin || r.state === 'declined' || r.state === 'importing') return null;
  const others = now ? all.filter((o) => covers(o, now)) : all, fits = others.filter((o) => o.fits), mine = now && (all.find((o) => same(o, now)) ?? now);
  // Before: what movo would take and the next best. Later: what is better, or better in another way, than the one there is
  const l = open ? (fits.length > 1 ? fits.slice(0, 3) : [...fits, ...others.filter((o) => !o.fits)].slice(0, 3)) : [...(mine ? [mine] : []), ...others.filter((o) => !same(o, now) && good(o, p.choices.languages)).sort((a, b) => b.size - a.size).slice(0, 3)];
  if (pick && !l.some((o) => same(o, pick))) l.push(pick);
  return (
    <section className="rb-ways">
      <h2>{ready ? 'Get a better one' : open ? 'Or get it another way' : 'Get another one instead'}</h2>
      <div className="rows">
        {!p.comes && all.length > 0 && (
          <div className="rb-way">
            <Row icon="list" title="Choose the release yourself" sub="Press one to see what it gets" trail={<Button label={`See all ${many(all.length, 'release')}`} onClick={() => sheet('releases')}>All {all.length}</Button>} />
            {l.length > 0 && (
              <div className="rb-offers" role="radiogroup" aria-label="Release">
                {l.map((o) => {
                  const its = same(o, now), on = pick ? same(o, pick) : its;
                  return (
                    <button key={`${o.indexerId} ${o.name}`} type="button" className="rb-offer" data-k={`of-${named(o)}`} role="radio" aria-checked={on} onClick={() => choose(its ? null : o)}>
                      <i><Icon name="check" /></i>
                      <span><b>{label(o)}</b><small>{part(o, p.wish)}{its ? (open ? "movo's choice" : ready ? 'The one you have' : 'The one on its way') : now ? unlike(o, now) : sound(o.facts)}{!o.fits && !its && o.whyNot.length > 0 && `. ${refused(o)}`}</small></span>
                      <em className="num">{gb(o.size)}</em>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <Row k="link" icon="link" title="Paste a link" sub="A release you found on a website" onClick={() => sheet('link')} />
        <Row k="file" icon="folder" title="Use a file you have" sub="Nothing is downloaded" onClick={() => sheet('file')} />
      </div>
    </section>
  );
}
