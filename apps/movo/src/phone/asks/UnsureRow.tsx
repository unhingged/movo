import { useRouter } from 'expo-router';
import { useAsks } from '@/api/asks';
import { Group, Poster, Row, Tag } from '@/kit';
import { many } from '@/look';
import { ofDownload, ofFiles } from './model';

/**
 * The line that leads to what movo isn't sure about, with the first question in it. downloads: only complete downloads that wait for an answer. Otherwise only files that are in the library already.
 * phone-me: this is the row on the page of the library, <UnsureRow />.
 */
export function UnsureRow({ downloads }: { downloads?: boolean }) {
  const router = useRouter(), { files: f, loads: l = [] } = useAsks(), n = downloads ? l.length : f?.files ?? 0, first = downloads ? l[0] && ofDownload(l[0]) : f?.items[0] && ofFiles(f.items[0]), more = (downloads ? n : f?.questions ?? 0) - 1;
  if (!n || !first) return null;
  const t = first.title, what = downloads ? 'download' : 'file';
  return <Group><Row title={n > 1 ? `${many(n, what)} movo isn't sure about` : `A ${what} movo isn't sure about`} sub={`${first.h}${more > 0 ? ` And ${more.toLocaleString('en-US')} more` : ''}`} {...(t && !t.none ? { img: <Poster id={t.id} title={t.name} size="s" quiet /> } : { icon: 'film' })} trail={<Tag tone="need" icon="eye">Answer</Tag>} onPress={() => router.push({ pathname: '/checks', params: downloads ? {} : { from: 'library' } })} /></Group>;
}
