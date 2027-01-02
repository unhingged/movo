import { View as Box } from 'react-native';
import { Button, Press, Row } from '@/kit';
import { CORNER, gb, haptic, Icon, many, T, useColours, useLarge, usePad } from '@/look';
import { Card } from './Choices';
import { otherWays, waysHead } from './model';
import type { View } from './view';
import { named } from './words';

/** Another release, a link, or a file that is here already. A release that is pressed shows in the result before it's taken. */
export function Ways({ sheet, ...v }: View) {
  const c = useColours(), large = useLarge(), pad = usePad(), { p, admin, away, open } = v, r = p.request, ways = otherWays(v);
  if (!admin || away || r.state === 'declined' || r.state === 'importing') return null;
  return (
    <Box>
      <T kind={pad ? 'strong' : 'head'} accessibilityRole="header" style={{ marginHorizontal: 4, marginBottom: 10 }}>{waysHead(r.state, open)}</T>
      <Card inset={58}>{[
        ways && (
          <Box key="offers">
            <Row icon="list" title="Choose the release yourself" sub="Press one to see what it gets" trail={<Button words={14} label={`See all ${many(ways.all, 'release')}`} onPress={() => sheet('releases')}>{`All ${ways.all}`}</Button>} />
            {ways.offers.length > 0 && (
              <Box accessibilityRole="radiogroup" accessibilityLabel="Release" style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
                {ways.offers.map(({ of: o, name, says, on, press }) => (
                    <Press key={`${o.indexerId} ${named(o)}`} role="radio" round={CORNER.card(12, -8)} sink={0.985} state={{ checked: on, selected: on }} label={`${name}, ${gb(o.size)}. ${says}`} onPress={() => { haptic.choose(); press(); }}>
                      <Box collapsable={false} style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 11, paddingRight: 8, paddingVertical: 9, borderRadius: CORNER.card(12, -8), backgroundColor: on ? c.fill : 'transparent' }}>
                        <Box style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.key : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: c.label3 }}>{on && <Icon name="check" size={12} color={c.onkey} bold={3.4} />}</Box>
                        <Box style={{ flex: 1, minWidth: 0 }}><T style={{ fontWeight: '600' }}>{name}</T><T kind={pad ? 'tiny' : 'small'} tone="label2">{says}</T>{large && <T num style={{ fontWeight: '600' }}>{gb(o.size)}</T>}</Box>
                        {!large && <T num style={{ fontWeight: '600' }}>{gb(o.size)}</T>}
                      </Box>
                    </Press>
                ))}
              </Box>
            )}
          </Box>
        ),
        <Row key="link" icon="link" title="Paste a link" sub="A release you found on a website" onPress={() => sheet('link')} />,
        <Row key="file" icon="folder" title="Use a file you have" sub="Nothing is downloaded" onPress={() => sheet('file')} />,
      ]}</Card>
    </Box>
  );
}
