import type { ReactNode, Ref } from 'react';
import { ScrollView, TVFocusGuideView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { px, SIZE, T, useColours, type IconName } from '../look';
import { Button } from './Button';

export interface PageProps {
  title: string;
  tools?: ReactNode;
  large?: boolean;
  /** The screen has its own heading on a picture, so none is written here */
  art?: boolean;
  onRefresh?: () => Promise<unknown>;
  wide?: boolean;
  foot?: ReactNode;
  /** Lies behind everything and doesn't scroll: a wide picture */
  behind?: ReactNode;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scroller?: Ref<ScrollView>;
  children: ReactNode;
}

/** A screen of the TV. Nothing stands nearer to the edge than the drawings say, because some TVs cut it off. The focus moves the scrolling. */
export function Page({ title, tools, art, foot, behind, onScroll, scroller, children }: PageProps) {
  const c = useColours();
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }} accessibilityLabel={title}>
      {behind}
      <ScrollView ref={scroller as never} showsVerticalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: SIZE.edge, paddingTop: SIZE.edgeTop, paddingBottom: px(80) }}>
        {!art && <TVFocusGuideView autoFocus style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: px(44) }}><T kind="title">{title}</T>{tools && <View style={{ flexDirection: 'row', gap: px(20) }}>{tools}</View>}</TVFocusGuideView>}
        {children}
        {foot && <View style={{ marginTop: px(40) }}>{foot}</View>}
      </ScrollView>
    </View>
  );
}

export const Tool = ({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void; dot?: boolean }) => <Button round icon={icon} label={label} onPress={onPress} />;
