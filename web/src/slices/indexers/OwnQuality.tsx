import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, keep, problem } from '../../api/client';
import type { LibraryFolderView, QualityDraft, QualitySettings, QualityView, TitleKind } from '../../api/types';
import { Button, Field, Group, Icon, list, many, Row, Sheet, Toggle, useToast } from '../../kit';
import { arrows } from '../../kit/arrows';
import { useQualityChange } from './api';

/* A quality of your own. One size leads to the other three, so there is only one to think about. */

type Sharp = 'any' | 'uhd' | 'hd' | 'low';
const SHARP: Record<Sharp, { name: string; say: string; want: number[] }> = {
  any: { name: '4K, or 1080p when there is none', say: 'Always gets something. Good for most homes', want: [2160, 1080] },
  uhd: { name: 'Only 4K', say: 'movo waits as long as there is only 1080p', want: [2160] },
  hd: { name: '1080p', say: 'Sharp on most TVs, in a much smaller file', want: [1080] },
  low: { name: '1080p, or 720p when there is none', say: 'For small screens and little room', want: [1080, 720] },
};
/** How large a two-hour film is, in GB. The steps grow, because nobody tells 60 from 61. */
const SIZES = [2, 3, 4, 6, 8, 10, 13, 17, 22, 30, 40, 60, 80];

const round = (n: number) => Number(n.toFixed(1)), said = (n: number) => `${round(n)} GB`;
const nearest = (gb: number) => SIZES.reduce((a, x, i) => (Math.abs(x - gb) < Math.abs(SIZES[a]! - gb) ? i : a), 0);
/** The most a film may have, and an episode, which is about a quarter of one. */
function sizes(best: number) {
  const most = best * 1.75, ep = round(best * 0.27);
  return { movieBest: best, movieMost: most < 10 ? Math.round(most * 2) / 2 : most < 35 ? Math.round(most) : Math.round(most / 5) * 5, episodeBest: ep, episodeMost: round(ep * 2.2) };
}

export const useMovieFolders = () => useQuery({ queryKey: ['library', 'folders'], queryFn: () => api<LibraryFolderView[]>('GET', '/library/folders') }).data ?? [];

/** From is where a new one starts, so that somebody only changes what they came to change. */
export function OwnSheet({ kind, from, change, all, onClose }: { kind: TitleKind; from: QualityView; change?: boolean; all: QualitySettings; onClose: () => void }) {
  const names = all.all.map((q) => q.name), free = () => { let n = 1; while (names.includes(n > 1 ? `Our own ${n}` : 'Our own')) n++; return n > 1 ? `Our own ${n}` : 'Our own'; };
  const [sharp, setSharp] = useState<Sharp>(() => (Object.keys(SHARP) as Sharp[]).find((k) => SHARP[k].want.join() === [...from.resolutions].sort((a, b) => b - a).join()) ?? 'any');
  const [hdr, setHdr] = useState(from.wantsHdr), [size, setSize] = useState(() => nearest(from.movieBest)), [name, setName] = useState(() => (change ? from.name : free()));
  // The one this sheet is about. A new one has an id as soon as it is saved: the list may know it before the sheet closes, and after a failure the next press goes on with it
  const [mine, setMine] = useState(change ? from.id : null);
  const id = useId(), toast = useToast(), folders = useMovieFolders(), choose = useQualityChange(), gone = useMutation({ mutationFn: () => api('DELETE', `/quality/own/${from.id}`) });
  const want = SHARP[sharp].want, uhd = want.includes(2160), s = sizes(SIZES[size]!), called = name.trim(), twice = all.all.some((q) => q.id !== mine && q.name.toLowerCase() === called.toLowerCase());
  const save = useMutation({
    mutationFn: async () => {
      const draft: QualityDraft = { name: called, resolutions: want, wantsHdr: uhd && hdr, ...s }, made = await api<QualityView>(mine ? 'PUT' : 'POST', `/quality/own${mine ? `/${mine}` : ''}`, draft);
      setMine(made.id);
      if (!change) await choose.mutateAsync({ [kind === 'movie' ? 'movies' : 'series']: made.id });
      keep(['quality'], await api<QualitySettings>('GET', '/quality'));
    },
    onSuccess: () => { onClose(); toast(change ? `${called} is changed` : `${kind === 'movie' ? 'Movies' : 'Series'} now take "${called}"`); },
  });
  const drop = () => gone.mutate(undefined, { onSuccess: () => { keep(['quality'], { ...all, all: all.all.filter((q) => q.id !== from.id) }); onClose(); toast(`${from.name} is gone`); }, onError: (e) => toast(e.message) });

  const room = Math.max(0, ...folders.filter((f) => f.kind === 'movie').map((f) => f.free ?? 0)) / 1e9, fit = Math.floor(room / s.movieBest);
  const used = change ? [all.movies === from.id && 'Movies', all.series === from.id && 'Series', ...folders.filter((f) => f.qualityId === from.id).map((f) => f.path)].filter((x): x is string => !!x) : [];
  const film = ['A two-hour film takes about ', said(s.movieBest)] as const, part = ['An episode takes about ', said(s.episodeBest)] as const, [big, small] = kind === 'series' ? [part, film] : [film, part];
  const odd = uhd && s.movieBest < 8 ? `Few films come in 4K this small, so movo would ${sharp === 'uhd' ? 'often find nothing' : 'mostly take 1080p'}.` : !uhd && s.movieBest > 17 ? 'More than 1080p needs. From about 13 GB on, nobody sees a difference.' : '';
  return (
    <Sheet title={change ? 'Change this quality' : 'Make your own'} onClose={onClose} main={{ label: change ? 'Save' : 'Save and use', busy: save.isPending, disabled: !called || twice, onClick: () => save.mutate() }}>
      <section className="group">
        <h2 id={`${id}-s`}>How sharp</h2>
        <div className="rows" role="radiogroup" aria-labelledby={`${id}-s`}>
          {(Object.keys(SHARP) as Sharp[]).map((k) => (
            <button key={k} type="button" className="row ad-radio" role="radio" aria-checked={k === sharp} tabIndex={k === sharp ? 0 : -1} onKeyDown={arrows} onClick={() => setSharp(k)}>
              <span className="body"><b>{SHARP[k].name}</b><small>{SHARP[k].say}</small></span><Icon name="check" />
            </button>
          ))}
          {uhd && <div className="row" data-k="qo-hdr"><span className="body"><b>HDR first</b><small>Brighter lights and richer colours, on a TV that can show them</small></span><Toggle on={hdr} onChange={setHdr} label="HDR first" /></div>}
        </div>
      </section>
      <section className="group ad-size">
        <h2><label htmlFor={`${id}-g`}>How much room</label></h2>
        <div className="rows">
          <p className="ad-big">{big[0]}<b>{big[1]}</b></p>
          <input className="ad-slide" id={`${id}-g`} type="range" min={0} max={SIZES.length - 1} step={1} value={size} onChange={(e) => setSize(Number(e.target.value))} style={{ '--at': size / (SIZES.length - 1) } as React.CSSProperties} aria-valuetext={`About ${said(s.movieBest)} a film`} />
          <p className="ad-ends"><span>Small file</span><span>Best picture</span></p>
        </div>
        <p className="foot">{`${small.join('')}. A film is never bigger than ${said(s.movieMost)}.${room ? ` There is room for about ${many(fit, 'more film', 'more films')} like that.` : ''}`}</p>
        {odd && <p className="ad-odd"><Icon name="info" /><span>{odd}</span></p>}
      </section>
      <Field label="Name" value={name} onChange={setName} error={twice ? 'There is already one with this name.' : save.error ? problem(save.error, 'name') ?? problem(save.error) : undefined} />
      {change && (used.length
        ? <p className="soft ad-used">{list(used)} {used.length > 1 || !used[0]!.includes('/') ? 'use' : 'uses'} this one. To delete it, choose another one there first.</p>
        : <div className="acts"><Button danger busy={gone.isPending} onClick={drop}>Delete this quality</Button></div>)}
    </Sheet>
  );
}

/** Every language movo can hear in the name of a release, besides the ones the page shows already. */
export function LanguagesSheet({ of: q, usual, speak, onClose }: { of: QualitySettings; usual: string[]; speak: (l: string) => React.ReactNode; onClose: () => void }) {
  return (
    <Sheet title="More languages" onClose={onClose}>
      <p className="soft ad-lead">movo only takes a film that is spoken in one of the languages you accept.</p>
      <Group>{[...q.knownLanguages].filter((l) => !usual.includes(l)).sort().map(speak)}</Group>
    </Sheet>
  );
}

/** What stands under the ready ones: making one, and the folders that take another. */
export function Others({ of: q, onOwn }: { of: QualitySettings; onOwn: () => void }) {
  const apart = useMovieFolders().flatMap((f) => { const own = q.all.find((x) => x.id === f.qualityId); return own ? [`${f.path} takes "${own.name}"`] : []; });
  return (
    <Group foot="What was chosen for one title counts first, then its folder, then the choice above.">
      <Row icon="plus" title="Make your own" sub="How sharp, and how much room a film may take" onClick={onOwn} />
      <Row icon="folder" title="Another quality for one folder" sub={list(apart) || 'Say, 4K only for the movies folder'} to="/settings/folders" />
    </Group>
  );
}
