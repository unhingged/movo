import { Children, type ReactNode } from 'react';
import { View } from 'react-native';
import { mix, type Said } from '@/look';
import { inkOf } from './Cover';
import { useGround } from './lists';
import { pt, ROUND } from './pt';
import { Calm } from './Room';
import { Line } from './Line';
import { Sign, type SignName } from './Sign';
import { useInk, W } from './W';

const ICON: Record<Said['tone'], SignName> = { ready: 'checkcircle', run: 'info', need: 'warn', fail: 'warn', off: 'info' };
/** What somebody has to know before anything else. actions: what they can do about it. */
export function Note({ tone = 'off', title, children, actions, after = 20 }: { tone?: Said['tone']; title: string; children?: ReactNode; actions?: ReactNode; after?: number }) {
  const c = useInk(), ground = useGround(), ink = tone === 'off' ? c.label3 : c[inkOf(tone)];
  return (
    <View style={{ flexDirection: 'row', gap: pt(12), maxWidth: pt(640), paddingVertical: pt(12), paddingHorizontal: pt(14), marginBottom: pt(after), borderRadius: pt(ROUND.card), backgroundColor: mix(ink, ground, 0.09), boxShadow: `inset 0 0 0 ${pt(0.5)}px ${mix(ink, ground, 0.26)}` }}>
      <Sign name={ICON[tone]} size={17} color={tone === 'off' ? c.label2 : ink} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <W size={14.5} high={19} weight="600">{title}</W>
        {typeof children === 'string' ? <W size={14.5} high={19} weight="500" tone="label2" style={{ marginTop: pt(3) }}>{children}</W> : children}
        {actions && <Calm style={{ marginTop: pt(12) }}><Line block={false} gap={pt(12)}>{actions}</Line></Calm>}
      </View>
    </View>
  );
}

/** Two things side by side. One alone has the whole width. */
export function Two({ children, gap = 24, left = 1 }: { children: ReactNode; gap?: number; /** How much wider the first one is */ left?: number }) {
  const all = Children.toArray(children);
  return all.length ? <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: pt(gap) }}>{all.map((x, i) => <View key={i} style={{ flex: i ? 1 : left, minWidth: 0 }}>{x}</View>)}</View> : null;
}
