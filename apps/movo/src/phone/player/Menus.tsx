import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import type { PlayStart } from '@/api/types';
import { T } from '@/look';
import { EVEN_SAYS, EVENS, how, says, sizes, sound, SPEEDS, useWordSize, WORD_SIZES, type Playing, type Speed } from '@/player';
import { Grown, useKept, type Small } from './Grown';
import { Heading, LINE, Line, OneOf, Plate, QUIET, Side, SMALL } from './lines';
import type { Sizes } from './sizes';

const CALLED: Record<Small, string> = { speed: 'Speed and picture', sound: 'Sound', subs: 'Subtitles' };
interface Of { p: Playing; film: PlayStart; z: Sizes; /** Something was pressed: everything stays a little longer */ onTouch: () => void; onClose: () => void }

/** The three menus over the bar, each out of its own button: how fast and how sharp, which sound, which subtitles. */
export function Menus({ open, p, z, bottom, room, onTouch, onClose }: Omit<Of, 'film'> & { open: Small | null; bottom: number; room: number }) {
  const [which, seen] = useKept(open), f = p.film;
  if (!which || !f) return null;
  const of = { p, film: f, z, onTouch, onClose };
  return <Grown key={which} which={which} label={CALLED[which]} seen={seen} z={z} bottom={bottom} room={room} onClose={onClose}>{which === 'speed' ? <Speeds {...of} /> : which === 'sound' ? <Sounds {...of} /> : <Subs {...of} />}</Grown>;
}

function Speeds({ p, film: f, z, onTouch, onClose }: Of) {
  const why = how(f, p.most, p.light);
  return <>
    <Heading first>Speed</Heading>
    <Side label="Speed" items={SPEEDS.map((v) => [`${v}`, v === 1 ? 'Normal' : `${v}`] as [string, string])} value={`${p.speed}`} onChange={(v) => { p.setSpeed(Number(v) as Speed); onTouch(); }} />
    <Heading>Picture</Heading>
    <OneOf label="Size of the picture">{sizes(f, p.most).map((s) => <Line key={s.most} z={z} name={s.name} says={says(s.most, f, p.dim)} on={p.most === s.most} onPress={() => { if (p.most !== s.most) { p.setMost(s.most); onClose(); } onTouch(); }} />)}</OneOf>
    <T kind="small" maxFontSizeMultiplier={SMALL} style={{ marginTop: 8, marginHorizontal: 12, marginBottom: 6, fontSize: 13, lineHeight: 18, color: QUIET }}><T kind="small" maxFontSizeMultiplier={SMALL} style={{ fontSize: 13, lineHeight: 18, fontWeight: '700', color: '#fff' }}>{why.word}</T>{` ${why.text}`}</T>
  </>;
}

function Sounds({ p, film: f, z, onTouch }: Of) {
  return <>
    <Heading first>Sound</Heading>
    {f.sounds.length ? <OneOf label="Sound">{f.sounds.map((s) => { const x = sound(s); return <Line key={s.id} z={z} name={x.name} says={x.says} on={s.on} onPress={() => { if (!s.on) p.setSound(s.id); onTouch(); }} />; })}</OneOf> : <Line z={z} name="This one has no sound" />}
    {f.even && f.sounds.length > 0 && <>
      <Heading>Even sound</Heading>
      <Side label="Even sound" items={EVENS} value={f.even} onChange={(v) => { p.setEven(v); onTouch(); }} />
      <T kind="small" maxFontSizeMultiplier={SMALL} style={{ marginTop: 8, marginHorizontal: 12, marginBottom: 6, fontSize: 13, lineHeight: 18, color: QUIET }}>{EVEN_SAYS}</T>
    </>}
  </>;
}

function Subs({ p, film: f, z, onTouch }: Of) {
  const [size, setSize] = useWordSize(), [all, setAll] = useState(false), many = f.subtitles.length > 6 && !all, list = many ? f.subtitles.filter((s, i) => i < 4 || s.id === p.subtitle?.id) : f.subtitles;
  useEffect(() => { setAll(false); }, [f.id]);
  const words = (m: number) => (m ? `${Math.abs(m)} s ${m < 0 ? 'earlier' : 'later'}` : 'As they are'), by = (d: number) => () => { const to = Math.max(-30, Math.min(30, p.move + d)); p.setMove(to); AccessibilityInfo.announceForAccessibility(words(to)); onTouch(); };
  return <>
    <Heading first>Subtitles</Heading>
    {f.subtitles.length ? (
      <OneOf label="Subtitles">
        <Line z={z} name="None" on={!p.subtitle} onPress={() => { p.setSubtitle(null); onTouch(); }} />
        {list.map((s) => <Line key={s.id} z={z} name={s.name} says={s.fresh ? 'movo found them just now' : s.picture ? 'Pictures, so the server draws them into the film' : undefined} on={p.subtitle?.id === s.id} onPress={() => { p.setSubtitle(s.id); onTouch(); }} />)}
        {many && <Line z={z} name={`Show all ${f.subtitles.length}`} onPress={() => { setAll(true); onTouch(); }} />}
      </OneOf>
    ) : <Line z={z} name="There are none for this one" />}
    <Missing p={p} film={f} z={z} onTouch={onTouch} />
    {p.subtitle && !p.subtitle.picture && <>
      <Heading>Their size</Heading><Side label="Size of the subtitles" items={WORD_SIZES} value={size} onChange={(v) => { setSize(v); onTouch(); }} />
      <Heading>When they come</Heading>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 4, marginBottom: 4 }}>
        <Plate wide hint="By half a second" onPress={by(-0.5)}>Earlier</Plate>
        <T kind="small" num center maxFontSizeMultiplier={1.27} style={{ minWidth: 80, fontSize: 14, lineHeight: 18, color: QUIET }}>{words(p.move)}</T>
        <Plate wide hint="By half a second" onPress={by(0.5)}>Later</Plate>
      </View>
    </>}
  </>;
}

/** Subtitles in a language that this copy doesn't have. movo looks for them while the film goes on. Those that nobody at home reads stand behind "Another language". */
function Missing({ p, film: f, z, onTouch }: Omit<Of, 'onClose'>) {
  const [all, setAll] = useState(false), list = f.finds ?? [], shown = list.filter((l) => l.reads || all || l.state !== 'missing');
  useEffect(() => { setAll(false); }, [f.id]);
  if (!list.length) return null;
  return (
    <View style={{ marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderColor: LINE }}>
      {shown.map((l) => l.state === 'looking' ? <Line key={l.language.code} z={z} busy name={`Looking for ${l.language.name}`} says="You can go on watching meanwhile." />
        // It says why itself: there are none, or the site has a limit for a day. Looking again is allowed
        : <Line key={l.language.code} z={z} icon="search" name={`Find ${l.language.name}`} says={l.why ?? 'movo looks for some that fit this copy.'} onPress={() => { p.find(l.language.code); onTouch(); }} />)}
      {shown.length < list.length && <Line z={z} icon="plus" name="Another language" onPress={() => { setAll(true); onTouch(); }} />}
    </View>
  );
}
