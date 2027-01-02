import { applicationId } from 'expo-application';
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { AppState } from 'react-native';
import { WebView } from 'react-native-webview';
import { outside } from './outside';
import { heard, leads, pageOf, STOP, TURNS, WAIT, ways, whoOf, type Said } from './says';

export interface Stops { stop: () => void; /** Just before it fills the screen */ turns: () => void }
const WHO = whoOf(applicationId);

/**
 * YouTube's own player in the device's web view. The view can open that and nothing else, keeps nothing on the device, and a link in it opens outside.
 * whole: the player has its own button for full screen. onSaid hears what comes of it, see says.ts.
 */
export const Film = memo(function Film({ of: key, name, whole, onSaid, ref }: { of: string; name: string; whole: boolean; onSaid: (what: Said) => void; ref?: Ref<Stops> }) {
  const view = useRef<WebView<object>>(null), source = useMemo(() => ({ html: pageOf({ key, name, who: WHO, whole }), baseUrl: WHO }), [key, name, whole]), late = useRef<ReturnType<typeof setTimeout>>(undefined), tell = useRef(onSaid);
  tell.current = onSaid;
  const stop = useCallback(() => view.current?.injectJavaScript(STOP), []), said = useCallback((what: Said) => { clearTimeout(late.current); tell.current(what); }, []), leave = useCallback((url: string | null) => { if (!url) return; stop(); outside(url); }, [stop]);
  useImperativeHandle(ref, () => ({ stop, turns: () => view.current?.injectJavaScript(TURNS) }), [stop]);
  useEffect(() => { late.current = setTimeout(() => said('silent'), WAIT); return () => clearTimeout(late.current); }, [said]);
  // The page does the same by itself, but an iPhone may put it to sleep before it can
  useEffect(() => { const x = AppState.addEventListener('change', (to) => { if (to === 'background') stop(); }); return () => x.remove(); }, [stop]);
  return (
    // Without <object>, the package says that it takes nothing at all
    <WebView<object>
      ref={view} source={source} style={{ flex: 1, backgroundColor: '#000' }}
      onMessage={(e) => { const what = heard(e.nativeEvent.data); if (what) said(what); }}
      // Everything comes to us: what isn't on this list, the package would open outside without asking
      originWhitelist={['*']} onShouldStartLoadWithRequest={(r) => { const { load, out } = ways(r, WHO); leave(out); return load; }} onOpenWindow={(e) => leave(leads(e.nativeEvent.targetUrl))}
      onError={() => said('silent')} onContentProcessDidTerminate={() => said('silent')} onRenderProcessGone={() => said('silent')} renderError={() => <></>}
      allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} allowsPictureInPictureMediaPlayback={false} allowsFullscreenVideo={whole}
      incognito sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} saveFormDataDisabled geolocationEnabled={false} allowFileAccess={false} mixedContentMode="never" javaScriptCanOpenWindowsAutomatically={false}
      scrollEnabled={false} bounces={false} overScrollMode="never" automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      allowsLinkPreview={false} allowsBackForwardNavigationGestures={false} textZoom={100} webviewDebuggingEnabled={__DEV__}
    />
  );
});
