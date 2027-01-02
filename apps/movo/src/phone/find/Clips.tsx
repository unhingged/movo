/* Trailers and extras in a row, after prototype/title/page.js. Their pictures are movo's own, so nothing is asked of YouTube before somebody presses. Then it plays at the top, where the large picture is. */
import { Image } from 'expo-image';
import { useState, type ComponentRef } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { art } from '@/api/client';
import type { TitleView } from '@/api/types';
import { Flow, Press } from '@/kit';
import { Blend } from '@/kit/Blend';
import { Icon, T, useCalm, useEdge, useLarge, usePad } from '@/look';
import { Disc } from './cards';
import { clipsOf, type Clip } from './extras';
import { H2, Section } from './heads';
import { CARD, Foot, OnShot, useInk } from './OnShot';
import { out } from './out';
import { useTube } from './tube/useTube';
import { Shade } from './Under';

export function Clips({ of: t }: { of: TitleView }) {
  const x = clipsOf(t), edge = useEdge(), large = useLarge(), pad = usePad(), width = pad ? (large ? 320 : 264) : large ? CARD.large : CARD.wide, gap = pad ? 20 : CARD.gap;
  if (!x) return null;
  return (
    <Section><Flow comes>
      <H2>{x.head}</H2>
      <FlatList horizontal data={x.clips} keyExtractor={(c) => c.video.key} showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={width + gap} style={{ marginHorizontal: -edge }} contentContainerStyle={{ gap, paddingHorizontal: edge + (pad ? 0 : 4), paddingVertical: 4 }} renderItem={({ item }) => (pad ? <Under of={item} width={width} /> : <One of={item} width={width} />)} />
    </Flow></Section>
  );
}

/** An app without a web view shows it at YouTube. */
function usePlayer(key: string) { const tube = useTube(); return (from: ComponentRef<typeof View> | null) => (tube ? tube.open(key, from) : out(`https://www.youtube.com/watch?v=${encodeURIComponent(key)}`)); }

/** On a tablet the words stand under the picture, as everywhere on its page. */
function Under({ of: { video: v, art: path, at }, width }: { of: Clip; width: number }) {
  const play = usePlayer(v.key), [from, setFrom] = useState<ComponentRef<typeof View> | null>(null);
  return (
    <Press ref={setFrom} round={12} sink={0.985} label={`Play ${v.name}, from YouTube`} onPress={() => play(from)} style={{ width }}>
      <View style={{ width, height: Math.round((width * 9) / 16), borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>{path ? <Part path={path} at={at} /> : <Calm />}<Disc size={42} /></View>
      <T numberOfLines={2} style={{ marginTop: 10, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{v.name}</T>
      <T kind="small" tone="label2" style={{ lineHeight: 20 }}>From YouTube</T>
    </Press>
  );
}

function One({ of: { video: v, art: path, at }, width }: { of: Clip; width: number }) {
  const ink = useInk(), play = usePlayer(v.key);
  return (
    <OnShot
      width={width} high={CARD.clip} aloud={`Play ${v.name}, from YouTube`} name={v.name} onPress={play}
      under={<>{path && <Part path={path} at={at} />}{!ink.large && <Shade at={[[0.32, 0], [0.62, 0.66], [0.9, 0.82]]} />}</>}
      foot={<><Icon name="play" size={13} color={ink.one} solid grows /><Foot color={ink.one}>From YouTube</Foot></>}
    />
  );
}
const Calm = () => <Blend colors={['#2a2e36', '#17191e']} style={StyleSheet.absoluteFill} />;
/** One part of a picture, so several cards with the same one don't look the same. When it doesn't come there is a calm ground. */
function Part({ path, at: [x, y, by] }: { path: `/${string}`; at: Clip['at'] }) {
  const calm = useCalm(), [gone, setGone] = useState(false), far = (by - 1) * 100;
  if (gone) return <Calm />;
  return <Image source={art(path)} recyclingKey={path} accessible={false} contentFit="cover" transition={calm ? 0 : 240} onError={() => setGone(true)} style={{ position: 'absolute', width: `${by * 100}%`, height: `${by * 100}%`, left: `${-far * x}%`, top: `${-far * y}%` }} />;
}
