import type { SubtitlePiece, TitleLanguage, TitleSubtitles } from '../../api/types';
import { Sheet } from '../../kit';
import { useSeason } from '../catalogue/api';
import { Add } from './Add';
import { All } from './All';
import { useMine, useSettings, type Spot } from './api';
import { Eps } from './Eps';
import { File } from './File';
import Locked from './Locked';
import { One } from './One';
import { Pick } from './Pick';
import { Time } from './Time';
import type { Open } from './window';
import type { Seen } from './words';
import { Wrong } from './Wrong';

/** Whatever is open on the page of a title. Only one at a time, and each knows where it leads. */
export default function Windows({ t, seen, at, said, onClose }: { t: TitleSubtitles; seen: Seen; at: Open; said?: { title: string; text: string }; onClose: () => void }) {
  const all = useMine().data?.all, spot = at.spot ?? null, folder = useSettings().data?.locked[0];
  if (at.on === 'all') return <Sheet key="all" title="Subtitles" cancel="Done" onClose={onClose}><All of={t} seen={seen} /></Sheet>;
  if (at.on === 'add') return seen.viewer || !all ? null : <Add of={t} seen={seen} onClose={onClose} />;
  if (at.on === 'folder') return folder ? <Locked of={folder} onClose={onClose} /> : null;
  const l = t.languages.find((x) => x.language.code === at.lang), code = l?.language ?? all?.find((x) => x.code === at.lang);
  if (!code) return null;
  // A language that nobody here has yet: somebody puts in a file for it
  const none = (s: number | null, e: number | null): SubtitlePiece => ({ season: s, episode: e, state: seen.view.service === 'off' ? 'off' : 'older', step: null, found: null, from: null, fit: null, movedBy: null, at: null, sounds: false, foreign: false, tries: 0, passedOver: 0, lastAt: null, nextAt: null, mine: false, saidBy: null, file: null });
  const lang: TitleLanguage = l ?? { language: code, home: false, mine: false, told: false, pieces: t.languages[0]!.pieces.map((p) => none(p.season, p.episode)) };
  if (at.on === 'eps') return <Sheet key="eps" title={`${code.name} subtitles`} cancel="Done" onClose={onClose}><Eps of={t} lang={lang} seen={seen} /></Sheet>;
  const piece = lang.pieces.find((p) => (p.season ?? 0) === (spot?.season ?? 0) && (p.episode ?? 0) === (spot?.episode ?? 0));
  if (!piece) return null;
  const one = { of: t, lang, spot, piece, seen, onClose };
  if (at.on === 'wrong' && !seen.viewer) return <Wrong {...one} />;
  if (at.on === 'time' && !seen.viewer) return <Time {...one} />;
  if (at.on === 'pick' && seen.admin) return <Pick {...one} />;
  if (at.on === 'file' && seen.admin) return <File {...one} />;
  return <Sheet key="one" title={`${code.name} subtitles`} cancel="Done" onClose={onClose}>{spot && <What id={t.titleId} spot={spot} />}<One key={`${at.lang}-${spot?.season}-${spot?.episode}`} {...one} said={said} /></Sheet>;
}

function What({ id, spot: s }: { id: string; spot: Spot }) {
  const name = useSeason(id, s.season).data?.find((e) => e.number === s.episode)?.name;
  return <p className="soft sb-what">Episode {s.episode} of season {s.season}{name && `, ${name}`}</p>;
}
