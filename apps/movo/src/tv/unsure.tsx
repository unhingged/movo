import { useAsks } from '@/api/asks';
import { Poster } from '@/kit';
import { many } from '@/look';
import { ofDownload, ofFiles } from '@/phone/asks/model';
import { openChecks } from './go';
import { Group, Pill, Row } from './stage/lists';
import { pt } from './stage/pt';

/** The line that leads to what movo isn't sure about, with the first question in it. downloads: only complete downloads that wait for an answer. Otherwise only files that are in the library already. */
export function UnsureRow({ downloads, after }: { downloads?: boolean; after?: number }) {
  const { files: f, loads: l = [] } = useAsks(), n = downloads ? l.length : f?.files ?? 0, first = downloads ? l[0] && ofDownload(l[0]) : f?.items[0] && ofFiles(f.items[0]), more = (downloads ? n : f?.questions ?? 0) - 1;
  const t = first?.title, what = downloads ? 'download' : 'file';
  return (
    <Group after={after}>
      {n > 0 && first && <Row title={n > 1 ? `${many(n, what)} movo isn't sure about` : `A ${what} movo isn't sure about`} sub={`${first.h}${more > 0 ? ` And ${more.toLocaleString('en-US')} more` : ''}`} high={82}
        {...(t && !t.none ? { img: <Poster id={t.id} title={t.name} size="s" quiet round={pt(6)} style={{ width: pt(40), height: pt(60) }} /> } : { icon: 'film' as const })} trail={<Pill tone="need" icon="eye">Answer</Pill>} onPress={() => openChecks(downloads ? undefined : 'library')} />}
    </Group>
  );
}
