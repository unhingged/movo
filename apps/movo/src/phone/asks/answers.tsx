import { View } from 'react-native';
import { Group, Poster, Press, Row } from '@/kit';
import { Icon, many, T, useLarge, useWide } from '@/look';
import type { Ask, One } from './model';

/** What somebody can do with the question on the page. */
export interface Act { yes(): void; is(t: One): void; skip(): void; film(path: string): void; rule(folderId: string, always: boolean): void; no(): void; back(): void; more(): void; out(): void; folder(): void; alone(): void; apart(): void; remove(): void }

/** Several titles: the posters are the buttons. */
export function Picks({ of, label, best, two, onPick }: { of: One[]; label: string; best?: string; /** Two next to each other, as large as they get: a choice between a few */ two?: boolean; onPick: (t: One) => void }) {
  const large = useLarge(), wide = useWide(), part = wide ? '25%' : large || two ? '50%' : '33.33%';
  return (
    <View accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, marginHorizontal: -7, marginBottom: 28 }}>
      {of.map((t) => {
        const mark = t.id === best;
        return (
          <View key={t.id} style={{ width: part, paddingHorizontal: 7 }}><Press label={[t.name, t.kind === 'series' ? 'series' : 'movie', t.year, mark && 'Same length', t.here && 'in the library'].filter(Boolean).join(', ')} round={12} onPress={() => onPick(t)}>
            <Poster id={t.id} title={t.name} quiet none={t.none} round={12} />
            <T kind="strong" numberOfLines={two ? undefined : 2} style={{ marginTop: 10 }}>{t.name}</T>
            <T kind="small" tone="label2">{[t.year, t.kind === 'series' && 'series'].filter(Boolean).join(', ')}</T>
            {mark ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name="check" size={14} tone="ready" bold={2.8} grows /><T kind="smallStrong" tone="ready">Same length</T></View> : t.here && <T kind="small" tone="label2">In the library</T>}
          </Press></View>
        );
      })}
    </View>
  );
}

/** What isn't a film or a series can stay out, one by one or the whole folder. */
export function Outs({ q, act }: { q: Ask; act: Act }) {
  if (q.c) return q.mode === 'more' ? null : <Group>{q.c.byHand ? <Row icon="close" title="Leave it alone" sub={`It stays in ${q.c.app ?? 'its folder'}, and movo stops asking`} chevron={false} onPress={act.alone} /> : <Row icon="trash" title="Remove it" sub="movo looks for another release, or stops looking" onPress={act.remove} />}</Group>;
  if (q.f!.was) return null;
  const some = q.files > 1, l = q.f!.leave, one = <Row key="one" icon="close" title={some ? `Leave these ${q.files} files out` : 'Leave this file out'} sub={some ? "movo doesn't show them and stops asking. They stay where they are" : "movo doesn't show it and stops asking. It stays where it is"} chevron={false} onPress={act.out} />;
  const folder = l && <Row key="all" icon="folder" title={`Leave everything in ${l.name} out`} sub={`${many(l.files, 'file')} now, and new ones later. You can take it back in a browser, in Settings, Folders`} chevron={false} onPress={act.folder} />;
  return <Group head="Not a movie or a series?">{q.mode === 'what' && some ? [folder, one] : [one, folder]}</Group>;
}
