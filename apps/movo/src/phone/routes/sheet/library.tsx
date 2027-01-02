import { View } from 'react-native';
import { runs, usePerson } from '@/api/client';
import { useLibrary } from '@/api/library';
import { Group, Row, Sheet, Switched } from '@/kit';
import { haptic, T } from '@/look';
import { Chip, Chips } from '@/phone/parts/Chip';
import { show, SORTS, useShown } from '@/phone/parts/shown';

/** How the library is sorted, and what it leaves out. Every press counts at once. */
export default function ShowLibrary() {
  const by = useShown(), admin = runs(usePerson()), first = useLibrary(by).data?.pages[0], genres = first?.genres ?? [];
  return (
    <Sheet title="Sort and filter" cancel="Done">
      <Group head="Sort">{SORTS.filter(([k]) => admin || k !== 'size').map(([k, text]) => <Row key={k} title={text} chosen={by.sort === k} onPress={() => { haptic.choose(); show({ sort: k }); }} />)}</Group>
      <Group>
        <Switched title="Not complete" sub="Only series with something missing" on={by.gaps} onChange={(gaps) => show({ gaps })} />
        {(by.subtitles || !!first?.lacking) && <Switched title="Subtitles missing" sub={`In a language ${admin ? 'somebody here reads' : 'you read'}`} on={by.subtitles} onChange={(subtitles) => show({ subtitles })} />}
      </Group>
      {genres.length > 0 && <View style={{ marginBottom: 12 }}>
        <T kind="head" style={{ marginHorizontal: 4, marginBottom: 10 }}>Genre</T>
        <Chips label="Genre">
          <Chip radio on={!by.genre} onPress={() => show({ genre: '' })}>All</Chip>
          {genres.map((g) => <Chip key={g} radio on={by.genre === g} onPress={() => show({ genre: by.genre === g ? '' : g })}>{g}</Chip>)}
        </Chips>
      </View>}
    </Sheet>
  );
}
