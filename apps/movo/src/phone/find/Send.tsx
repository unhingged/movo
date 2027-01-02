/* A title for somebody else, through the device's own sheet. What goes out is in extras.ts. */
import { useRef, type ComponentRef } from 'react';
import { findNodeHandle, Share, View } from 'react-native';
import type { TitleView } from '@/api/types';
import { failed, Tool } from '@/kit';
import { DROID } from '@/kit/Droid';
import { sendOf } from './extras';

export function Send({ of: t }: { of: Pick<TitleView, 'id' | 'name' | 'year'> }) {
  const { name, message } = sendOf(t), here = useRef<ComponentRef<typeof View>>(null);
  // On a tablet the sheet comes out of this button. It stands alone in the bar, so what goes wrong has no room beside it
  const send = () => { const anchor = findNodeHandle(here.current); void Share.share({ message }, { subject: name, dialogTitle: `Send ${name}`, ...(anchor ? { anchor } : {}) }).catch(() => failed("That can't be sent from here")); };
  return <View ref={here} collapsable={false}><Tool icon={DROID ? 'pass' : 'sendup'} label="Send it to somebody" onPress={send} /></View>;
}
