import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { useMe } from '@/api/client';
import { useIndexer, useSites } from '@/api/indexers';
import { Button, Empty, Load, Sheet } from '@/kit';
import { CORNER, LIFT, T, useColours, useDark } from '@/look';
import { CopyRow } from '@/phone/parts/Share';

const long = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), soft = { marginHorizontal: 4, marginBottom: 16 } as const;

/** What somebody can pass on so that a site gets mended for everyone. movo itself sends nothing. */
export function ReportSheet({ id }: { id: string }) {
  const c = useColours(), dark = useDark(), { page: one, gone } = useIndexer(id), x = one.data?.indexer, version = useMe().data?.version, list = useSites().data?.list, page = list?.report?.replace('{site}', encodeURIComponent(!x || x.site.id === 'file' ? '' : x.site.id));
  if (gone) return <Sheet title="Report it" cancel="Done"><Empty icon="indexers" title="This indexer is gone">It was removed.</Empty></Sheet>;
  if (!x) return <Sheet title="Report it" cancel="Done"><Load of={one}>{() => null}</Load></Sheet>;
  return (
    <Sheet title="Report it" cancel="Done">
      <T tone="label2" style={soft}>{page ? 'This opens a public page at GitHub, so that somebody can mend it for everyone. Everybody there can see which site you use. You can read and change it before you send it.' : 'Copy these lines and pass them on to the people who make movo, so that somebody can mend it for everyone.'}</T>
      <View style={{ gap: 10, marginBottom: 18 }}>
        {[['Site', x.name], ['What is wrong', x.trouble?.repair ? 'The results come back, but without names and sizes' : x.trouble?.title ?? 'The results can no longer be read'], ['Versions', `movo ${version ?? ''}${list?.at ? `, list of ${long(list.at)}` : ''}`]].map(([label = '', text = '']) => <View key={label} style={{ backgroundColor: c.card, borderRadius: CORNER.card(14), boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}><CopyRow label={label} text={text} /></View>)}
      </View>
      {page && <View style={{ alignItems: 'flex-start', marginBottom: 18 }}><Button icon="open" onPress={() => void WebBrowser.openBrowserAsync(page)}>Open the report page</Button></View>}
      <T tone="label2" style={soft}>It doesn't hold your name, your sign-in there, or anything you searched for.</T>
    </Sheet>
  );
}
