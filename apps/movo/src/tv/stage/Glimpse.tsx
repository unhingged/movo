import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { art } from '@/api/client';
import { Couch } from '../../../modules/couch';
import { levels } from '../../../modules/levels';
import { fills } from './fills';
import { FILM } from './move';
import { othersPlay, pieceRuns, useSounds } from './previews';
import { fader, Voice, type Out } from './sound';

/** Its sound. The TV fades it by itself (modules/couch, modules/levels): JavaScript has its hands full just when somebody goes from one title to the next. Only an app that was built before that does it here. */
function outOf(p: VideoPlayer): Out {
  const safe = (f: () => void) => { try { f(); } catch { /* The player has gone with its page, and its sound with it */ } };
  const tv = Couch ?? levels, fade = tv?.fade ? (to: number, ms: number) => tv.fade!(p, to, ms) : fader((to) => safe(() => { p.volume = to; }));
  return { open: () => safe(() => { p.volume = 0; p.muted = false; }), shut: () => safe(() => { p.muted = true; }), fade: (to, ms) => safe(() => fade(to, ms)) };
}
/**
 * A short piece of the film itself, over its picture at the top of Home, with its sound (sound.ts). It is asked for while somebody still looks at the picture, and stands ready on its first one. on: now it is to play.
 * Nobody sees anything of it before its first picture is really there (onComes), and when it never comes nobody learns of it. How much of it is seen is said from outside, so a press can take it away at once.
 */
export function Glimpse({ of, on, seen, shape, whole = false, onComes, onEnds }: { /** Whose piece. null: nothing is loaded or kept */ of: string | null; on: boolean; seen: SharedValue<number>; /** How wide its place is against its height. Without it, it fills the TV */ shape?: number; /** It fills the screen, without words: then it is as loud as a film */ whole?: boolean; /** It plays, for so many milliseconds from now on */ onComes: (long: number) => void; onEnds: () => void }) {
  const player = useVideoPlayer(null, (p) => { p.muted = true; p.loop = false; p.audioMixingMode = 'mixWithOthers'; p.keepScreenOnWhilePlaying = false; p.showNowPlayingNotification = false; p.staysActiveInBackground = false; p.allowsExternalPlayback = false; });
  const [there, setThere] = useState<string | null>(null), [box, setBox] = useState(fills(null)), asked = useRef<string | null>(null), look = useAnimatedStyle(() => ({ opacity: seen.value })), says = useRef({ onComes, onEnds }), /** Something else on this TV played when it was loaded. Asked then, because an Android TV counts this piece too as soon as it plays */ others = useRef(true);
  says.current = { onComes, onEnds };
  useEffect(() => {
    asked.current = of; setThere(null);
    if (of) others.current = othersPlay();
    // A piece that was seen goes out softly first
    const wait = setTimeout(() => { const { uri, headers } = of ? art(`/art/glimpse/${encodeURIComponent(of)}`) : { uri: '', headers: {} }; player.replaceAsync(of ? { uri, headers, contentType: 'progressive' } : null).catch(() => { /* Then the picture stays */ }); }, of ? 0 : FILM.gone + 60);
    return () => clearTimeout(wait);
  }, [of, player]);
  useEffect(() => {
    if (!on || !of) { const wait = setTimeout(() => player.pause(), FILM.gone + 60); return () => clearTimeout(wait); }
    player.play();
    if (there !== of) return;
    const long = Math.max(1000, (player.duration - player.currentTime) * 1000);
    says.current.onComes(long);
    // It may get stuck on its way
    const wait = setTimeout(() => says.current.onEnds(), long + 3000);
    return () => clearTimeout(wait);
  }, [on, of, there, player]);
  // The TV takes a moment until it knows that it has stopped
  useEffect(() => { if (!on || !of) return; pieceRuns(1); return () => { setTimeout(() => pieceRuns(-1), FILM.gone + 400); }; }, [on, of]);
  // Not for somebody who has the screen read to them, or who listens to something else on this TV. The piece plays all the same. One that was made before they had sound stays as it is
  const sounds = useSounds(), [voice] = useState(() => new Voice(outOf(player))), /** How many sounds the player has found. It looks for them beside the picture, and on a slow line it knows them only after the first one: then the sound comes in later */ [found, setFound] = useState(0);
  useEventListener(player, 'availableAudioTracksChange', ({ availableAudioTracks }) => setFound(availableAudioTracks.length));
  useEffect(() => { if (!on || !of || there !== of || !sounds || others.current || !player.availableAudioTracks.length) return; voice.comes(() => (player.duration - player.currentTime) * 1000); return () => voice.goes(); }, [on, of, there, sounds, found, player, voice]);
  useEffect(() => voice.whole(whole), [voice, whole]);
  useEffect(() => () => voice.cut(), [voice]);
  useEventListener(player, 'playToEnd', () => { if (on) says.current.onEnds(); });
  useEventListener(player, 'statusChange', ({ status }) => { if (status === 'error' && on && there) says.current.onEnds(); });
  return (
    <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, look]}>
      <VideoView player={player} nativeControls={false} contentFit="cover" allowsPictureInPicture={false} accessible={false} focusable={false} allowsVideoFrameAnalysis={false} surfaceType="textureView" onFirstFrameRender={() => { if (!asked.current) return; setBox(fills((player.videoTrack ?? player.availableVideoTracks[0])?.size, shape)); setThere(asked.current); }} style={{ position: 'absolute', left: 0, right: 0, top: `${box.top * 100}%`, height: `${box.high * 100}%` }} />
    </Animated.View>
  );
}
