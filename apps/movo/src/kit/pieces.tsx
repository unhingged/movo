import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { art, lettering } from '../api/client';
import { DEVICE } from '../api/device';
import type { RequestState } from '../api/types';
import { CORNER, hue, Icon, LIFT, mix, px, say, SIZE, T, useColours, useCalm, type IconName, type Step, type Tone, usePad } from '../look';
import { Blend } from './Blend';
import { Still } from './Still';
import { toneOf } from './tone';

export interface PosterProps {
  id: string;
  title: string;
  /** s: in a row, m: in a card. Without one it fills its place */
  size?: 's' | 'm' | 'l';
  /** The words next to it say what it is, so a screen reader leaves it out */
  quiet?: boolean;
  /** movo knows that there is none */
  none?: boolean;
  round?: number;
  /** In a wide frame: which part of it is seen, counted from its top */
  from?: `${number}%`;
  /** Its picture is drawn */
  onShown?: () => void;
  /** It has none */
  onMissing?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
/** A picture comes softly over the colour of its place, once. Whoever comes back finds it there at once: it stays in the memory, as long as the device has room. */
const once = (calm: boolean, duration: number) => ({ cachePolicy: 'memory-disk' as const, transition: { duration: calm ? 0 : duration, skipOnCacheHit: 'memory' as const } });
const WIDTH = { s: [40, 6], m: [64, CORNER.cover(8)], l: [96, CORNER.cover(10)] } as const;

/** Where a cover has a shadow on Apple, a view inside cuts it: one view that does both would cut it in quarters of a circle (React Native 0.88, RCTViewComponentView's _containerView) */
const LIFTED = Platform.OS === 'ios' && !DEVICE.tv;

/** The cover of a film or a series. Without one: its name on a colour that is always the same for this title. */
/** How round the corners of such a cover are. */
export const cornerOf = (p: PosterProps) => p.round ?? (p.size ? WIDTH[p.size][1] : SIZE.poster);
export function Poster({ id, title, size, quiet, none, round, from, onShown, onMissing, style, children }: PosterProps) {
  const [failed, setFailed] = useState<string>(), calm = useCalm(), h = hue(id, 31, 7), bare = none || failed === id, /* On a TV many of them come at once, and their colours for a moment look like flashing. There only what has no picture gets a colour */ plain = DEVICE.tv && !bare;
  const [w, r] = size ? WIDTH[size].map((n) => (DEVICE.tv ? px(n * 1.8) : n)) as [number, number] : [undefined, SIZE.poster];
  const all = (
    <>
      {!plain && <Blend colors={[`hsl(${h},34%,42%)`, `hsl(${(h + 40) % 360},40%,20%)`]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />}
      {bare && !size && <T kind={DEVICE.tv ? 'strong' : 'smallStrong'} maxFontSizeMultiplier={1.3} numberOfLines={4} style={{ position: 'absolute', left: '8%', right: '8%', bottom: '6%', color: '#fff', fontFamily: 'MovoSans-Bold' }}>{title}</T>}
      {!bare && <Image source={art(`/art/${encodeURIComponent(id)}/poster`)} recyclingKey={id} contentFit="cover" contentPosition={from ? { left: '50%', top: from } : undefined} {...once(calm, 180)} onDisplay={onShown} onError={() => { setFailed(id); onMissing?.(); }} style={StyleSheet.absoluteFill} />}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: round ?? r, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,.2)' }]} />
      {children}
    </>
  );
  return (
    <View accessible={!quiet} accessibilityRole="image" accessibilityLabel={quiet ? undefined : title} importantForAccessibility={quiet ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={quiet}
      style={[{ aspectRatio: 2 / 3, width: w, borderRadius: round ?? r, overflow: LIFTED ? undefined : 'hidden', backgroundColor: plain ? '#1e1f22' : `hsl(${h},36%,24%)`, boxShadow: DEVICE.tv ? undefined : LIFT[size ?? 'l'] }, style]}>
      {LIFTED ? <View style={[StyleSheet.absoluteFill, { borderRadius: round ?? r, overflow: 'hidden' }]}>{all}</View> : all}
    </View>
  );
}

/** A wide picture: of a title, large behind a page, or of an episode. Nothing is shown while there is none. */
export function Wide({ id, season, episode, large, little, style, onShown, onMissing }: { id: string; season?: number | null; episode?: number | null; large?: boolean; /** An episode in a place of up to 120 points */ little?: boolean; style?: StyleProp<ViewStyle>; onShown?: () => void; onMissing?: () => void }) {
  const calm = useCalm(), of = encodeURIComponent(id), still = season != null && episode != null, path: `/${string}` = still ? `/art/${of}/${season}/${episode}` : `/art/${of}/backdrop${large ? '?size=large' : ''}`;
  const look = { accessible: false, contentFit: 'cover', ...once(calm, 240), onDisplay: onShown, onError: onMissing, style: StyleSheet.absoluteFill } as const;
  return <View style={[{ overflow: 'hidden', backgroundColor: `hsl(${hue(id, 31, 7)},14%,16%)` }, style]}>{still ? <Still path={path} little={little} {...look} /> : <Image source={art(path)} recyclingKey={path} {...look} />}</View>;
}

/** The name of a title as its own lettering. Its name in movo's font where there is none. */
export function Lettering({ id, title, width, height, left }: { id: string; title: string; width: number; height: number; left?: boolean }) {
  const [failed, setFailed] = useState<string>();
  if (failed === id) return <T kind="big" center={!left} numberOfLines={3} adjustsFontSizeToFit style={{ color: '#fff', maxWidth: width }}>{title}</T>;
  return <Image accessible accessibilityRole="header" accessibilityLabel={title} source={lettering(id)} recyclingKey={id} contentFit="contain" contentPosition={left ? 'left' : 'center'} onError={() => setFailed(id)} style={{ width, height }} />;
}

const FRAMES = ['Asked', 'Approved', 'Found', 'Downloading', 'Ready'];
const AT: Record<RequestState, number> = { asked: 0, declined: 0, approved: 1, searching: 1, nothing: 1, found: 2, downloading: 3, importing: 3, ready: 4 };

/** The five frames: where a title is on its way home. The same strip everywhere in movo. big: with words, for a screen of its own. bare: without them, where the state stands next to it. */
export function Frames({ of: r, big, bare }: { of: Step; big?: boolean; bare?: boolean }) {
  const c = useColours(), { tone, text } = say(r), full = r.state === 'ready', now = AT[r.state], ink = full ? c.ready : tone === 'off' ? c.label3 : tone === 'run' || tone === 'ready' ? c.run : c[tone];
  const tv = DEVICE.tv, pad = usePad() && !tv, high = tv ? px(big ? 52 : 18) : big ? 32 : 11, round = big ? high / 4 : high * 0.28, rim = big ? 2 : 1.5, off = rim + 1;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={text} style={{ flexDirection: 'row', gap: big ? 8 : 3, alignItems: 'flex-start', alignSelf: big ? 'stretch' : 'flex-start', padding: big ? off : 2 }}>
      {FRAMES.map((name, i) => {
        const done = i < now || full, here = i === now && !full, part = i === 3 && r.state === 'downloading' ? r.percent : i <= now ? 100 : 0;
        return (
          <View key={name} style={big ? { flex: 1, minWidth: 0 } : { width: tv ? px(38) : pad ? 16 : 22, marginHorizontal: here ? 2 : 0 }}>
            <View style={{ height: high, borderRadius: round, overflow: 'hidden', backgroundColor: here ? mix(ink, c.card, 0.32) : c.fill2, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${part}%`, backgroundColor: ink }} />
              {big && done && <Icon name={i === 4 ? 'play' : 'check'} size={tv ? px(26) : 15} color={c.card} bold={3} solid={i === 4} />}
            </View>
            {here && <View pointerEvents="none" style={{ position: 'absolute', left: -off, right: -off, top: -off, height: high + off * 2, borderRadius: round + off, borderWidth: rim, borderColor: ink, opacity: 0.62 }} />}
            {big && !bare && <T kind="tiny" center maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} tone={done || here ? 'label' : 'label2'} style={[{ marginTop: 9, marginHorizontal: tv ? 0 : -8 }, !tv && { fontSize: 11, lineHeight: 14, fontWeight: done || here ? '600' : '400' }]}>{name}</T>}
          </View>
        );
      })}
    </View>
  );
}

/** One or two words about a state, or about a file: "4K". */
export function Tag({ tone = 'off', icon, children }: { tone?: Tone; icon?: IconName; children: string }) {
  const c = useColours(), ink = toneOf(c, tone);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: DEVICE.tv ? px(10) : 5, minHeight: DEVICE.tv ? px(44) : 24, paddingLeft: DEVICE.tv ? px(18) : icon ? 8 : 10, paddingRight: DEVICE.tv ? px(18) : 10, paddingVertical: 2, borderRadius: 99, alignSelf: 'flex-start', backgroundColor: tone === 'off' ? c.fill : mix(ink, c.card, 0.11) }}>
      {icon && <Icon name={icon} size={DEVICE.tv ? px(22) : 13} color={ink} bold={2.6} grows />}
      <T kind="tinyStrong" num style={{ color: ink, flexShrink: 1 }}>{children}</T>
    </View>
  );
}
/** Where a request is, as a tag. */
export function Status({ of }: { of: Step }) { const s = say(of); return <Tag tone={s.tone} icon={s.icon}>{s.text}</Tag>; }
/** Where a request is, as a line of text with its icon. */
export function Line({ of }: { of: Step }) {
  const c = useColours(), s = say(of), ink = toneOf(c, s.tone);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Icon name={s.icon} size={SIZE.iconSmall} color={ink} bold={2.5} grows /><T kind="smallStrong" num style={{ color: ink, flexShrink: 1 }}>{s.text}</T></View>;
}

/** How far somebody is in a film, from 0 to 1. */
export function Bar({ at, tone, high = DEVICE.tv ? px(8) : 6, over }: { at: number; tone?: Tone; high?: number; /** It lies on a picture. 'cover': on one without a shade under it */ over?: boolean | 'cover' }) {
  const c = useColours();
  return <View style={{ height: high, borderRadius: high, overflow: 'hidden', backgroundColor: over ? `rgba(255,255,255,${over === 'cover' ? 0.42 : 0.34})` : c.fill2 }}><View style={{ height: '100%', borderRadius: high, width: `${Math.max(0, Math.min(1, at)) * 100}%`, backgroundColor: over ? '#fff' : tone === 'off' && !DEVICE.tv ? c.label3 : tone ? toneOf(c, tone) : c.label }} /></View>;
}

const NOTE: Record<Tone, IconName> = { ready: 'checkcircle', need: 'warn', fail: 'stop', run: 'info', off: 'info' };
/** Something to know on this screen. need and fail are read out at once. */
export function Note({ tone = 'off', title, children, actions }: { tone?: Tone; title: string; children?: ReactNode; actions?: ReactNode }) {
  const c = useColours(), ink = tone === 'off' ? c.label3 : c[tone], tv = DEVICE.tv, pad = usePad() && !tv;
  return (
    <View accessibilityLiveRegion={tone === 'fail' || tone === 'need' ? 'assertive' : 'none'} accessibilityRole={tone === 'fail' || tone === 'need' ? 'alert' : undefined}
      style={{ flexDirection: 'row', gap: tv ? px(22) : 12, paddingVertical: tv ? px(26) : 15, paddingHorizontal: tv ? px(30) : 17, borderRadius: CORNER.card(SIZE.card - 2), backgroundColor: mix(ink, c.card, 0.09), borderWidth: StyleSheet.hairlineWidth, borderColor: mix(ink, c.card, 0.3), marginBottom: tv ? px(36) : 24 }}>
      <Icon name={NOTE[tone]} color={tone === 'off' ? c.label2 : ink} grows />
      <View style={{ flex: 1, gap: 3 }}>
        <T kind="strong">{title}</T>
        {children != null && (typeof children === 'string' ? <T tone="label2" style={pad && { maxWidth: 690 }}>{children}</T> : children)}
        {actions && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>{actions}</View>}
      </View>
    </View>
  );
}
