import type { ReactNode } from 'react';
import { View } from 'react-native';
import { ApiProblem, runs, usePerson } from '@/api/client';
import { Empty, Load, type Loaded, type Shape } from '@/kit';
import { Icon, T } from '@/look';
import { date } from './words';

/** Load for what comes from the movie database. Without a key trying again doesn't help, so it says what does. The key itself is put in where movo runs, in the browser. */
export function FromDatabase<X>({ of, like, columns, own, children }: { of: Loaded<X>; like?: Shape; columns?: number; own?: boolean; children: (data: X) => ReactNode }) {
  const me = usePerson(), code = of.data === undefined && of.error instanceof ApiProblem ? of.error.code : '';
  if (code !== 'no-key' && code !== 'key-refused') return <Load of={of} like={like} columns={columns} own={own}>{children}</Load>;
  const gone = code === 'no-key';
  return <Empty icon="film" title={gone ? 'No key for the movie database' : "The movie database doesn't accept the key"}>{`movo gets titles, posters and episodes from there.${runs(me) ? ` ${gone ? 'The key is free. ' : ''}Put it in with a browser, in Settings.` : ' The person who runs movo can add a key.'}`}</Empty>;
}
export const Old = ({ since }: { since: string | null | undefined }) => since ? <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20, paddingHorizontal: 4 }}><Icon name="clock" size={16} tone="label2" /><T kind="small" tone="label2" style={{ flex: 1 }}>{`The movie database doesn't answer right now. This is from ${date(since.slice(0, 10))}.`}</T></View> : null;
