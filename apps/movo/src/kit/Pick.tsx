import { useState } from 'react';
import { ActionSheetIOS, findNodeHandle, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useRef, type ComponentRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CORNER, haptic, Icon, SIZE, T, useColours } from '../look';
import { Press } from './Press';
import { Row } from './rows';

/** One of many, behind a button that says which one it is. For two to five short ones take Seg, there all of them are seen at once. */
export function Pick<V extends string>({ label, items, value, onChange, wide }: { label: string; items: [value: V, text: string][]; value: V; onChange: (value: V) => void; wide?: boolean }) {
  const c = useColours(), [open, setOpen] = useState(false), ref = useRef<ComponentRef<typeof View>>(null), { bottom } = useSafeAreaInsets(), now = items.find(([k]) => k === value)?.[1] ?? '';
  const take = (k: V) => { setOpen(false); if (k !== value) { haptic.choose(); onChange(k); } };
  const show = () => {
    if (Platform.OS !== 'ios') { setOpen(true); return; }
    // The one that is chosen has the tick in its name: the device's own list has no other place for it
    ActionSheetIOS.showActionSheetWithOptions({ title: label, options: [...items.map(([k, t]) => (k === value ? `✓ ${t}` : t)), 'Cancel'], cancelButtonIndex: items.length, anchor: findNodeHandle(ref.current) ?? undefined }, (i) => { const x = items[i]; if (x) take(x[0]); });
  };
  return (
    <>
      <Press ref={ref} label={`${label}, ${now}`} hint="Shows the choices" onPress={show} round={wide ? CORNER.card(15) : SIZE.button / 2} sink={0.97} style={wide ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }}>
        {/* wide: it looks like a field, because it stands among them */}
        {({ pressed }) => <View style={[{ minHeight: SIZE.button, borderRadius: SIZE.button, paddingLeft: 16, paddingRight: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: pressed ? c.fill2 : c.fill }, wide && { minHeight: 50, borderRadius: CORNER.card(15), paddingLeft: 13, borderWidth: 1, borderColor: c.label3, backgroundColor: pressed ? c.fill : c.card }]}><T kind={wide ? 'body' : 'strong'} style={{ flexShrink: 1, flexGrow: wide ? 1 : 0 }}>{now}</T><Icon name="updown" size={wide ? 18 : 15} tone={wide ? 'label' : 'label2'} /></View>}
      </Press>
      {open && (
        <Modal transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable accessibilityLabel="Close" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: c.dim, justifyContent: 'flex-end' }}>
            <View style={{ maxHeight: '70%', backgroundColor: c.raise, borderTopLeftRadius: SIZE.card, borderTopRightRadius: SIZE.card, paddingTop: 16, paddingBottom: bottom + 8 }}>
              <T kind="strong" style={{ marginHorizontal: 18, marginBottom: 8 }}>{label}</T>
              <ScrollView accessibilityRole="radiogroup">{items.map(([k, t]) => <Row key={k} title={t} chosen={k === value} onPress={() => take(k)} />)}</ScrollView>
            </View>
          </Pressable>
        </Modal>
      )}
    </>
  );
}
