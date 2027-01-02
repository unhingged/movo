import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { PlayStart } from '@/api/types';
import { T } from '@/look';
import { EVEN_SAYS, EVENS, how, says, sizes, sound, SPEEDS, useWordSize, WORD_SIZES, type Playing, type Speed } from '@/player';
import { Finds } from './Finds';
import type { Box } from './Panel';
import { Halves } from './Halves';
import { Few, Head, One } from './rows';
import { When } from './When';

/** Everything one can choose while something plays. It shows at once. */
export function Choices({ p, film: f, sure = true, edge, top, bottom, head, onTouch }: { p: Playing; film: PlayStart; /** Not sure: it isn't open. Then only the languages show, and none of them is marked */ sure?: boolean; onTouch: () => void } & Box) {
  const [size, setSize] = useWordSize(), [all, setAll] = useState(false), many = f.subtitles.length > 6 && !all, list = many ? f.subtitles.filter((s, i) => i < 4 || s.id === p.subtitle?.id) : f.subtitles, why = how(f, p.most, p.light), does = (act: () => void) => () => { act(); onTouch(); };
  useEffect(() => { setAll(false); }, [f.id]);
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: edge, paddingTop: top, paddingBottom: bottom }} showsVerticalScrollIndicator={false}>
      {head && <View style={{ marginHorizontal: -edge }}>{head}</View>}
      {(sure || f.subtitles.length > 0) && <Head first>Subtitles</Head>}
      {!sure && !f.subtitles.length ? null : f.subtitles.length === 0 ? <T kind="small" tone="label2" style={{ marginLeft: 4 }}>There are none for this one.</T> : (
        <Few label="Subtitles">
          <One name="None" on={sure && !p.subtitle} onPress={does(() => p.setSubtitle(null))} />
          {list.map((s) => <One key={s.id} name={s.name} says={s.fresh ? 'movo found them just now' : s.picture ? 'Pictures, so the server draws them into the film' : undefined} on={p.subtitle?.id === s.id} onPress={does(() => p.setSubtitle(s.id))} />)}
          {many && <One name={`Show all ${f.subtitles.length}`} onPress={() => setAll(true)} />}
        </Few>
      )}
      <Finds p={p} onTouch={onTouch} />
      {p.subtitle && !p.subtitle.picture && <><Head>Their size</Head><Halves label="Size of the subtitles" items={WORD_SIZES} value={size} onChange={(v) => { setSize(v); onTouch(); }} /><Head>When they come</Head><When p={p} onTouch={onTouch} /></>}
      {f.sounds.length > 0 && <><Head>Sound</Head><Few label="Sound">{f.sounds.map((s) => { const x = sound(s); return <One key={s.id} name={x.name} says={x.says} on={s.on} onPress={does(() => { if (!s.on) p.setSound(s.id); })} />; })}</Few></>}
      {f.even && f.sounds.length > 0 && <><Head>Even sound</Head><Halves label="Even sound" items={EVENS} value={f.even} onChange={(v) => { p.setEven(v); onTouch(); }} /><T kind="small" tone="label2" style={{ marginTop: 12, marginHorizontal: 4 }}>{EVEN_SAYS}</T></>}
      {sure && <><Head>Speed</Head>
      <Halves label="Speed" items={SPEEDS.map((v) => [`${v}`, v === 1 ? 'Normal' : `${v}`] as [string, string])} value={`${p.speed}`} onChange={(v) => { p.setSpeed(Number(v) as Speed); onTouch(); }} />
      <Head>Picture</Head>
      <Few label="Size of the picture">{sizes(f, p.most).map((s) => <One key={s.most} name={s.name} says={says(s.most, f, p.dim)} on={p.most === s.most} onPress={does(() => { if (p.most !== s.most) p.setMost(s.most); })} />)}</Few>
      <T kind="small" tone="label2" style={{ marginTop: 12, marginHorizontal: 4 }}><T kind="smallStrong">{why.word}</T>{` ${why.text}`}</T></>}
    </ScrollView>
  );
}
