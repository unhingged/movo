import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { View } from 'react-native';
import { DEVICE } from '../api/device';
import { Face } from '../faces/Face';
import { CORNER, haptic, Icon, LIFT, mix, px, SIZE, T, useColours, useDark, useLarge, usePad, type IconName, type Tone } from '../look';
import { Poster } from './pieces';
import { Knob } from './Toggle';
import { Flow } from './Flow';
import { Press, type PressProps } from './Press';

export { toneOf } from './tone';
export { Face };

/** An icon in a small square, at the start of a row. */
export function Glyph({ icon, tone }: { icon: IconName; tone?: Tone }) {
  const c = useColours(), s = DEVICE.tv ? px(60) : 32, ink = tone && tone !== 'off' ? c[tone] : c.label;
  return <View style={{ width: s, height: s, borderRadius: CORNER.sign(s, s * 0.3), alignItems: 'center', justifyContent: 'center', backgroundColor: tone && tone !== 'off' ? mix(ink, c.card, 0.12) : c.fill }}><Icon name={icon} size={DEVICE.tv ? px(32) : 18} color={ink} /></View>;
}

export interface RowProps extends Pick<PressProps, 'onPress' | 'onLongPress' | 'hold' | 'atOnce' | 'label' | 'hint' | 'disabled' | 'first' | 'actions' | 'onAction'> {
  title: string;
  /** A word after the title that says less than it: (you) */
  soft?: string;
  /** Read already, so the title is less strong */
  old?: boolean;
  sub?: ReactNode;
  icon?: IconName;
  tone?: Tone;
  /** Something else in place of the icon: a Poster, a Face */
  img?: ReactNode;
  /** At the end: a word, a Tag, a Toggle. A row that can be pressed has no button in it */
  trail?: ReactNode;
  /** The arrow at the end. On by itself when the row can be pressed */
  chevron?: boolean;
  /** One of several, and this one has the tick */
  chosen?: boolean;
  /** More than one can have it, so each shows a ring that fills */
  several?: boolean;
  danger?: boolean;
  /** The title is the name of a file, so it is smaller */
  file?: boolean;
  /** A little lower, in long lists of one line each: episodes */
  low?: boolean;
}

export function Row({ title, soft, old, file, low, sub, icon, tone, img, trail, chevron, chosen, several, danger, onPress, label, ...rest }: RowProps) {
  const c = useColours(), large = useLarge(), tv = DEVICE.tv, pad = usePad() && !tv, arrow = chevron ?? (!!onPress && chosen === undefined && !danger);
  const words = typeof trail === 'string' || typeof trail === 'number';
  const inside = (focused: boolean, pressed: boolean) => {
    const lit = tv && focused, ink = lit ? '#0b0c0f' : danger ? c.fail : c.label;
    return (
      <View style={{ minHeight: low && !tv ? 50 : pad ? 56 : SIZE.row, flexDirection: 'row', alignItems: 'center', gap: tv ? px(24) : 12, paddingHorizontal: tv ? px(30) : 14, paddingVertical: tv ? px(16) : low ? 7 : 10, backgroundColor: lit ? '#ffffff' : pressed ? c.fill : 'transparent', borderRadius: tv ? px(20) : 0 }}>
        {img ?? (icon && <Glyph icon={icon} tone={tone} />)}
        <View style={[{ flex: 1, minWidth: 0 }, !large && !tv && { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={{ color: ink, fontWeight: tv ? undefined : old ? '500' : '600' }} kind={tv ? 'strong' : file ? 'tiny' : 'body'}>{title}{soft && <T tone="label2">{` ${soft}`}</T>}</T>
            {sub != null && (typeof sub === 'string' ? <T kind={pad ? 'tiny' : 'small'} tone="label2" style={lit && { color: '#3b3f47' }}>{sub}</T> : sub)}
          </View>
          {trail != null && (words ? <T tone="label2" num style={[{ flexShrink: 1, maxWidth: large ? undefined : '58%' }, lit && { color: '#3b3f47' }]}>{trail}</T> : <View style={{ flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{trail}</View>)}
        </View>
        {several && <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: chosen ? 0 : 1.5, borderColor: c.label3, backgroundColor: chosen ? c.key : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{chosen && <Icon name="check" size={17} color={c.onkey} bold={2.6} />}</View>}
        {chosen && !several && <Icon name="check" size={tv ? px(34) : 20} color={lit ? ink : c.label} bold={2.6} />}
        {arrow && <Icon name="next" size={tv ? px(28) : 16} color={lit ? '#5a5e67' : c.label3} bold={2.4} />}
      </View>
    );
  };
  if (!onPress) return <View accessible={words || trail == null} accessibilityLabel={label}>{inside(false, false)}</View>;
  return (
    <Press {...rest} onPress={onPress} bare={tv} round={tv ? 0 : 12} lift={1.015} sink={1} label={label ?? [soft ? `${title} ${soft}` : title, typeof sub === 'string' && sub, words && trail].filter(Boolean).join(', ')} role={chosen === undefined ? 'button' : several ? 'checkbox' : 'radio'} state={chosen === undefined ? undefined : several ? { checked: chosen } : { selected: chosen, checked: chosen }}>
      {({ focused, pressed }) => inside(focused, pressed)}
    </Press>
  );
}

/** A cover, words and an arrow side by side. With large text the words go under the cover, so they have the whole width and nothing is left out. */
export function Stack({ cover, end, right = 14, children }: { cover: ReactNode; end?: ReactNode; right?: number; children: ReactNode }) {
  const large = useLarge(), room = { paddingLeft: 14, paddingRight: right, paddingVertical: 12 };
  if (large) return <View style={{ ...room, gap: 8 }}><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>{cover}{end}</View>{children}</View>;
  return <View style={{ ...room, flexDirection: 'row', alignItems: 'center', gap: 14 }}>{cover}{children}{end}</View>;
}

/** Rows on one card, with a heading over it and a sentence under it. full: the lines between them go the whole width, for rows that are cards of their own, such as a request with its buttons. inset: where the lines begin, when the rows are pieces of their own and the group can't see what they start with: 58 after an icon, 66 after a small cover. art: on a tablet, on the page of a title, where headings are larger and the groups stand closer. two: on a tablet, rows in two columns. */
export function Group({ head, foot, full, inset, art, two, moves, children }: { /** Its rows come and go while it is seen: a new one fades in, and the others go to their places */ moves?: boolean; head?: string; foot?: ReactNode; full?: boolean; inset?: number; art?: boolean; two?: boolean; children: ReactNode }) {
  const c = useColours(), dark = useDark(), tv = DEVICE.tv, pad = usePad() && !tv, rows = flat(children), Box = moves && !tv ? Flow : View, One = moves && !tv ? Coming : Fragment;
  return (
    <Box style={{ marginBottom: tv ? px(44) : pad ? (art ? 14 : 30) : 28 }}>
      {head && <T kind={pad ? (art ? 'name' : 'strong') : 'head'} accessibilityRole="header" style={pad && art ? ON_ART : { marginHorizontal: tv ? px(30) : 4, marginBottom: tv ? px(14) : 10 }}>{head}</T>}
      <Box style={tv ? { gap: px(6) } : { backgroundColor: c.card, borderRadius: pad ? CORNER.card(16) : SIZE.card, overflow: 'hidden', boxShadow: LIFT.card[dark ? 'dark' : 'light'], ...(pad && two ? { flexDirection: 'row', flexWrap: 'wrap' } : {}) }}>
        {pad && two ? rows.map((row, i) => <View key={(isValidElement(row) && row.key) || i} style={{ width: '50%' }}>{i > 1 && <View pointerEvents="none" style={{ height: 1, marginBottom: -1, zIndex: 1, marginLeft: startOf(row), backgroundColor: c.sep }} />}{row}</View>) : rows.map((row, i) => <One key={(isValidElement(row) && row.key) || i}>{i > 0 && !tv && <View pointerEvents="none" style={{ height: 1, marginBottom: -1, zIndex: 1, marginLeft: full ? 0 : inset ?? startOf(row), backgroundColor: c.sep }} />}{row}</One>)}
      </Box>
      {foot != null && <Box><T kind={pad ? 'tiny' : 'small'} tone="label2" style={{ marginHorizontal: tv ? px(30) : 4, marginTop: tv ? px(14) : 10, ...(pad ? { maxWidth: 580 } : {}) }}>{foot}</T></Box>}
    </Box>
  );
}
const Coming = ({ children }: { children: ReactNode }) => <Flow comes>{children}</Flow>;
/** A heading on the page of a title, on a tablet. */
export const ON_ART = { fontSize: 21, lineHeight: 26, marginBottom: 12 } as const;
/** Where the words of a row begin. */
const startOf = (row: ReactNode) => { const { icon, img } = isValidElement<RowProps>(row) ? row.props : {}, kind = isValidElement(img) ? img.type : null; return img ? (kind === Face ? 58 : kind === Poster ? 66 : 14) : icon ? 58 : 14; };
const flat = (children: ReactNode): ReactNode[] => Children.toArray(children).flatMap((x) => (isValidElement<{ children?: ReactNode }>(x) && x.type === Fragment ? flat(x.props.children) : [x]));

/** On or off, at once. In a row it is the row that is pressed: <Switched title="…" on={…} onChange={…} />. */
export function Switched({ title, sub, icon, on, onChange, disabled, first }: { title: string; sub?: string; icon?: IconName; on: boolean; onChange: (on: boolean) => void; disabled?: boolean; first?: boolean }) {
  const pad = usePad(), flip = () => { haptic.choose(); onChange(!on); };
  if (DEVICE.tv) return <Row title={title} sub={sub} icon={icon} trail={on ? 'On' : 'Off'} chevron={false} onPress={disabled ? undefined : flip} first={first} />;
  return (
    <Press role="switch" label={[title, sub].filter(Boolean).join(', ')} state={{ checked: on }} sink={1} disabled={disabled} onPress={flip}>
      <View style={{ minHeight: pad ? 56 : SIZE.row, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 }}>
        {icon && <Glyph icon={icon} />}
        <View style={{ flex: 1 }}><T style={{ fontWeight: '600' }}>{title}</T>{sub && <T kind={pad ? 'tiny' : 'small'} tone="label2">{sub}</T>}</View>
        <View pointerEvents="none" style={{ opacity: disabled ? 0.5 : 1 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Knob on={on} /></View>
      </View>
    </Press>
  );
}
