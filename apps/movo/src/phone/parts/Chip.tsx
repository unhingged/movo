import { View } from 'react-native';
import { Press } from '@/kit';
import { haptic, Icon, T, useColours, type IconName } from '@/look';

/** One of many short choices that stand next to each other, such as genres and languages. The chosen ones are dark and have a tick. radio: only one of them at a time. */
export function Chip({ children, on, icon, radio, raised, small, roomy, disabled, onPress }: { children: string; /** White on a page with a light, as under "Not here yet" */ raised?: boolean; /** A little smaller, where many of them stand above a list */ small?: boolean; /** A little more room at its sides, on a tablet */ roomy?: boolean; on?: boolean; icon?: IconName; radio?: boolean; disabled?: boolean; onPress: () => void }) {
  const c = useColours(), ink = on ? c.onkey : c.label, sign = on ? 'check' : icon;
  return (
    <Press role={on === undefined ? 'button' : radio ? 'radio' : 'checkbox'} label={children} state={on === undefined ? undefined : { checked: on, selected: on }} round={99} disabled={disabled} onPress={() => { haptic.choose(); onPress(); }}>
      <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: roomy ? 18 : 16, paddingVertical: 6, borderRadius: 99, backgroundColor: on ? c.key : raised ? c.card : c.fill, ...(raised ? { boxShadow: '0 1px 3px rgba(0,0,0,.05)' } : {}) }}>
        {sign && <Icon name={sign} size={16} color={ink} bold={2.6} grows />}
        <T kind="smallStrong" style={{ color: ink, flexShrink: 1, ...(small ? {} : { fontSize: 16, lineHeight: 22 }) }}>{children}</T>
      </View>
    </Press>
  );
}
export const Chips = ({ label, children }: { label: string; children: React.ReactNode }) => <View accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
