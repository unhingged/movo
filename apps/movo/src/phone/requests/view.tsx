import { useRouter } from 'expo-router';
import { ask, Button } from '@/kit';
import { MONO, T, usePad } from '@/look';
import { useCancel, type Sees } from './model';

export type SheetName = 'decline' | 'releases' | 'link' | 'file' | 'ask';
/** What the parts of this screen share: what model.ts knows about it, and the sheets that lie over it. */
export interface View extends Sees { sheet: (name: SheetName) => void }

export function Cancel({ wide, big, sheet: _, ...v }: View & { wide?: boolean; big?: boolean }) {
  const router = useRouter(), pad = usePad(), can = useCancel(v, ask, () => { if (router.canGoBack()) router.back(); else router.replace('/requests'); });
  return can && <Button danger wide={wide} big={big && !pad} busy={can.busy} disabled={v.act.isPending} onPress={can.press}>{can.label}</Button>;
}

/** A path on the server's disk. */
export const Path = ({ children }: { children: string }) => <T kind="tiny" tone="label2" selectable style={{ ...MONO, flexShrink: 1 }}>{children}</T>;
