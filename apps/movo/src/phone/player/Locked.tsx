import { View } from 'react-native';
import { Over, Press } from '@/kit';
import { Icon, T } from '@/look';
import { Comes } from './Comes';
import type { Shape } from './shape';

/** The screen is locked against touches, for a child or for a bag. A press shows only this. */
export function Locked({ on, shape: s, onUnlock }: { on: boolean; shape: Shape; onUnlock: () => void }) {
  return (
    <Comes on={on} style={{ left: 16, right: 16, bottom: Math.max(34, s.kind === 'tall' ? s.edge.bottom + 16 : 0), alignItems: 'center' }}>
      {(seen) => (
        <Over thick round={32} seen={seen} style={{ maxWidth: '100%' }} inner={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 8, paddingLeft: 22, paddingRight: 8 }}>
          <T kind="strong" maxFontSizeMultiplier={1.4} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600', flexShrink: 1, color: '#fff' }}>The screen is locked</T>
          {/* Its own button: with very large text it grows only as far as the words beside it, so both fit on the line */}
          <Press label="Unlock" onPress={onUnlock} round={99} sink={0.96}>
            {({ pressed }) => <View style={{ minHeight: 48, borderRadius: 99, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: pressed ? '#dfe1e6' : '#fff' }}><Icon name="unlock" size={20} color="#111316" bold={2.2} /><T kind="strong" maxFontSizeMultiplier={1.4} style={{ fontSize: 16, lineHeight: 21, color: '#111316' }}>Unlock</T></View>}
          </Press>
        </Over>
      )}
    </Comes>
  );
}
