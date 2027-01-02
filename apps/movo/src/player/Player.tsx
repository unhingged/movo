import { VideoView, type VideoPlayer } from 'expo-video';
import { Fragment, type ReactNode, type Ref } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { DEVICE } from '../api/device';
import type { WordSize } from './like';
import type { Playing } from './usePlayer';

export interface PlayerProps {
  playing: Playing;
  player: VideoPlayer;
  /** How large the subtitles are */
  words?: WordSize;
  /** How wide this picture is, for the size of the subtitles. The whole screen when it is left out */
  width?: number;
  /** Their normal size, when the screen knows better than the width */
  size?: number;
  /** How far the subtitles stand above the bottom, so buttons don't cover them */
  lift?: number;
  /** How far those at the top stand below it */
  drop?: number;
  /** What stands at the right, so the words keep to the left of it */
  right?: number;
  /** As long as `on`, the subtitles stand at the top, because buttons lie at the bottom. Both places have their own, so nothing travels through the picture */
  high?: { on: boolean; top: number; left: number; right: number; size: number };
  /** What darkens the picture for the buttons. It lies under the subtitles, or it would darken them too */
  shade?: ReactNode;
  /** Other words are on the screen right now */
  quiet?: boolean;
  view?: Ref<VideoView>;
  /** The buttons that lie on the picture */
  children?: ReactNode;
}
const SIZES = { small: 0.78, normal: 1, large: 1.36 };
const far = (width: number) => Math.max(14, Math.min(40, width * 0.018 + 5.2));

/** The picture and its subtitles, nothing else. No buttons of the system: every screen draws movo's own from `playing`. The TV is `quiet` and draws its subtitles too. It fills what it stands in. */
export function Player({ playing, player, words = 'normal', width = 1000, size: normal, lift = 24, drop = 24, right, high, shade, quiet, view, children }: PlayerProps) {
  // An iPhone only does this with a film that runs. Android has to be told
  const size = (normal ?? far(width)) * SIZES[words], goesSmall = !DEVICE.tv && (Platform.OS === 'ios' || playing.state === 'playing' || playing.state === 'waiting');
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <VideoView ref={view} player={player} nativeControls={false} contentFit="contain" allowsPictureInPicture={!DEVICE.tv} startsPictureInPictureAutomatically={goesSmall} style={StyleSheet.absoluteFill} accessible={false} allowsVideoFrameAnalysis={false}
        onFirstFrameRender={playing.shown} onPictureInPictureStart={() => playing.setSmall(true)} onPictureInPictureStop={() => playing.setSmall(false)} />
      {shade}
      {!quiet && !playing.small && (
        <>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, high && { opacity: high.on ? 0 : 1, transitionProperty: 'opacity', transitionDuration: 220 }]}>
          {(['top', 'bottom'] as const).map((edge) => {
            const cues = playing.cues.filter((c) => c.top === (edge === 'top'));
            return cues.length > 0 && <View key={edge} style={{ position: 'absolute', left: '5%', right: right ?? '5%', [edge]: edge === 'top' ? drop : lift, alignItems: 'center', gap: 4 }}>{cues.map((c) => <Words key={`${c.from}-${c.text}`} text={c.text} size={size} />)}</View>;
          })}
        </Animated.View>
        {high && playing.cues.length > 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', top: high.top, left: high.left, right: high.right, alignItems: 'center', gap: 4, opacity: high.on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 220 }}>{playing.cues.map((c) => <Words key={`${c.from}-${c.text}`} text={c.text} size={high.size * SIZES[words]} soft />)}</Animated.View>}
        </>
      )}
      {children}
    </View>
  );
}

const Line = ({ size, soft, children }: { size: number; soft?: boolean; children: ReactNode }) => (
  <Text allowFontScaling={false} style={{ color: soft ? 'rgba(255,255,255,.8)' : '#fff', textAlign: 'center', fontSize: size, lineHeight: size * 1.28, fontWeight: '600', /* The iPhone's font runs wider than in a browser, above all when it is small */ letterSpacing: Platform.OS === 'ios' ? (size < 18 ? -0.4 : -0.1) : 0 }}>{children}</Text>
);
/** White on a dark ground, each line with its own, so it can be read on snow and at night. */
function Words({ text, size, soft }: { text: string; size: number; /** Beside buttons: a little quieter */ soft?: boolean }) {
  let slanted = false;
  return (
    <View style={{ alignItems: 'center' }}>
      {text.split('\n').map((line, i) => (
        <View key={i} style={{ backgroundColor: soft ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.6)', borderRadius: size * 0.3, paddingHorizontal: size * 0.42, paddingTop: size * 0.06, paddingBottom: size * 0.12, marginTop: i ? -1 : 0 }}>
          <Line size={size} soft={soft}>
            {line.split(/(<\/?i>)/).map((part, k) => { if (part === '<i>' || part === '</i>') { slanted = part === '<i>'; return null; } return part ? <Fragment key={k}>{slanted ? <Text style={{ fontStyle: 'italic' }}>{part}</Text> : part}</Fragment> : null; })}
          </Line>
        </View>
      ))}
    </View>
  );
}
