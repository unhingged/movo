import { useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { problem } from '@/api/client';
import { size, useCheckChange } from '@/api/downloads';
import type { CheckView } from '@/api/types';
import { Group, Note, Press, Row } from '@/kit';
import { Icon, many, T, useCalm, type IconName } from '@/look';
import { TagsFolder } from '@/phone/parts/TagsFolder';
import { Outs, type Act } from './answers';
import type { Ask } from './model';

const KIND: Record<string, [icon: IconName, says: string]> = { video: ['film', ''], subtitles: ['captions', 'Subtitles'], extra: ['film', 'Goes to its extras folder'], program: ['stop', 'A program. movo never opens it'], archive: ['file', "Packed. movo can't unpack it"], junk: ['file', 'Stays where it is'] };

/** Everything somebody rarely needs, one press away: tags, folder, the files inside, and the ways out. */
export function More({ q, open, act }: { q: Ask; open: boolean; act: Act }) {
  const calm = useCalm(), turn = useAnimatedStyle(() => ({ transform: [{ rotate: withTiming(open ? '0deg' : '-90deg', { duration: calm ? 0 : 200 }) }] }));
  if (q.f?.was) return null;
  return (
    <View>
      <Press role="button" label="More" state={{ expanded: open }} round={8} onPress={act.more} style={{ alignSelf: 'flex-start', marginBottom: open ? 14 : 18 }}>
        <View style={{ minHeight: 44, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 11 }}><Animated.View style={turn}><Icon name="down" size={17} tone="label2" grows /></Animated.View><T kind="strong" tone="label2">More</T></View>
      </Press>
      {open && (
        <>
          {q.c?.canFile && <Tags of={q.c} />}
          {q.c && q.mode !== 'is' && q.mode !== 'more' && q.c.files.some((f) => f.kind === 'video') && <Group><Row icon="search" title="It's another title" sub="Find the right one" chevron={false} onPress={act.no} /></Group>}
          <Inside of={q.c ? q.c.files.map((f) => ({ name: f.name, icon: KIND[f.kind]?.[0] ?? 'file', sub: f.kind === 'subtitles' ? 'Subtitles' : [size(f.size), KIND[f.kind]?.[1]].filter(Boolean).join('. '), odd: !['video', 'subtitles'].includes(f.kind) })) : q.f!.inside.map((f) => ({ name: f.name, icon: 'film', sub: size(f.size), odd: false }))} total={q.c ? q.c.files.length : q.files} />
          {q.f?.together && <Group><Row icon="list" title="Ask about them one by one" sub="When they aren't the same after all" chevron={false} onPress={act.apart} /></Group>}
          {q.mode !== 'what' && <Outs q={q} act={act} />}
        </>
      )}
    </View>
  );
}

/** movo's own tags for a download, and the folder they lead to. Both can be corrected before it goes into the library. */
function Tags({ of: c }: { of: CheckView }) {
  const change = useCheckChange(c.id), [want, setWant] = useState<string[]>(), now = change.isPending && want ? c.tags.map((x) => ({ ...x, on: want.includes(x.tag) })) : c.tags, folders = c.rules.length > 1 ? [] : c.folders;
  return (
    <View>
      {problem(change.error) && <Note tone="fail" title={problem(change.error)!} />}
      <TagsFolder tags={now.map((t) => ({ id: t.tag, name: t.name, on: t.on }))} onTags={(tags) => { setWant(tags); change.mutate({ tags }); }} folder={c.folderId ?? ''} byTags={c.byTags} folders={folders} onFolder={(folderId) => change.mutate({ folderId })} />
    </View>
  );
}

function Inside({ of, total }: { of: { name: string; icon: IconName; sub: string; odd: boolean }[]; total: number }) {
  const [all, setAll] = useState(false), few = of.length > 5 && !all;
  if (!of.length) return null;
  // Whatever is odd shows without asking
  const shown = few ? [...of.slice(0, 5), ...of.slice(5).filter((f) => f.odd).slice(0, 4)] : of;
  return (
    <Group head={many(total, 'file')} foot={all && total > of.length ? `And ${total - of.length} more.` : undefined}>
      {shown.map((f, i) => <Row file key={`${i}${f.name}`} icon={f.icon} title={f.name} sub={f.sub} />)}
      {of.length > 5 && <Row title={few ? `Show all ${of.length} files` : 'Show fewer'} chevron={false} onPress={() => setAll(!all)} />}
    </Group>
  );
}
