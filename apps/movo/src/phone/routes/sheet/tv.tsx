import { useMutation } from '@tanstack/react-query';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { read, short } from '@/api/address';
import { problem, usePerson } from '@/api/client';
import { letIn, usePairAsk } from '@/api/play';
import { session } from '@/api/session';
import type { PairAsk, ScreenKind } from '@/api/types';
import { Button, Note, Sheet } from '@/kit';
import { CORNER, haptic, Icon, mix, T, useColours } from '@/look';
import { tidy, TvCode } from '@/phone/parts/Code';

const KIND: Record<ScreenKind, string> = { appleTv: 'Apple TV', androidTv: 'Android TV', iphone: 'iPhone', ipad: 'iPad', android: 'Android device', browser: 'browser' };

/** A TV shows six characters. Whoever types or scans them here lets it in as themselves: /sheet/tv?code=… when the phone's own camera read the picture. */
export default function LetTv() {
  const { code: brought } = useLocalSearchParams<{ code?: string }>(), router = useRouter(), [code, setCode] = useState(tidy(brought ?? '', true)), [scan, setScan] = useState(false), [inside, setInside] = useState<PairAsk>();
  const asks = usePairAsk(code), yes = useMutation({ mutationFn: (_: PairAsk) => letIn(code), onSuccess: (_, who) => { haptic.done(); setInside(who); }, onError: haptic.wrong });
  const again = () => { setInside(undefined); setCode(''); setScan(false); yes.reset(); };
  useEffect(() => { if (asks.isError) haptic.wrong(); }, [asks.isError]);

  if (inside) return (
    <Sheet title="Let a TV in" cancel="Done">
      <Card icon="checkcircle" done title={`${inside.name} is signed in`} text="The TV goes on by itself. You can sign it out again in your account." />
      <View style={{ gap: 10 }}><Button main big wide onPress={() => router.back()}>Done</Button><Button big wide onPress={again}>Let another one in</Button></View>
    </Sheet>
  );
  if (code.length === 6 && asks.data) return (
    <Sheet title="Let a TV in" cancel="Close">
      <Asks of={asks.data} />
      {yes.error && <Note tone="fail" title={problem(yes.error) ?? problem(yes.error, 'code') ?? "That didn't work"} />}
      <View style={{ gap: 10 }}><Button main big wide busy={yes.isPending} onPress={() => yes.mutate(asks.data)}>Let it in</Button><Button big wide disabled={yes.isPending} onPress={again}>No</Button></View>
    </Sheet>
  );
  if (scan) return <Sheet title="Let a TV in" cancel="Close"><Scan onCode={(c) => { haptic.done(); setCode(c); setScan(false); }} onType={() => setScan(false)} /></Sheet>;
  const wrong = code.length === 6 && asks.error ? (problem(asks.error, 'code') ?? problem(asks.error)) : undefined;
  return (
    <Sheet title="Let a TV in" cancel="Close">
      <View style={{ gap: 14, marginBottom: 26 }}><Step n={1}>Open movo on the TV and choose Sign in with your phone.</Step><Step n={2}>Type the code that the TV shows, or scan its picture.</Step></View>
      <TvCode value={code} onChange={setCode} busy={code.length === 6 && asks.isFetching} error={asks.isFetching ? undefined : wrong} help={code.length === 6 ? 'Looking for the TV' : "Six letters and numbers. It doesn't matter how you type them."} />
      <Button big wide icon="camera" onPress={() => setScan(true)}>Scan the picture</Button>
    </Sheet>
  );
}

function Asks({ of: { name, kind } }: { of: PairAsk }) {
  const me = usePerson(), what = KIND[kind] ?? 'device';
  return <Card icon="tv" title={`Let ${name} in?`} text={`This ${what} wants to use movo as ${me.name}. It sees what you see: what you were watching, and what you asked for.\n\nOnly say yes when the TV is in front of you.`} />;
}

function Card({ icon, title, text, done }: { icon: 'tv' | 'checkcircle'; title: string; text: string; done?: boolean }) {
  const c = useColours();
  return (
    <View accessible accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 8, paddingTop: 12, paddingBottom: 24, paddingHorizontal: 8 }}>
      <View style={{ width: 72, height: 72, borderRadius: CORNER.sign(72, 22), marginBottom: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? mix(c.ready, c.ground, 0.12) : c.fill }}><Icon name={icon} size={38} tone={done ? 'ready' : undefined} bold={1.8} /></View>
      <T kind="title" center accessibilityRole="header" style={{ fontSize: 27, lineHeight: 32 }}>{title}</T>
      {text.split('\n\n').map((p) => <T key={p} tone="label2" center>{p}</T>)}
    </View>
  );
}
function Step({ n, children }: { n: number; children: string }) {
  const c = useColours();
  return <View accessible style={{ flexDirection: 'row', gap: 14 }}><View style={{ width: 28, height: 28, borderRadius: 28, marginTop: -2, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}><T maxFontSizeMultiplier={1.2} style={{ fontSize: 15, lineHeight: 20, fontWeight: '700' }}>{n}</T></View><T style={{ flex: 1, lineHeight: 24 }}>{children}</T></View>;
}

/** The phone's camera, in the sheet. The picture on the TV holds movo's address and the code; only the code counts, because this phone knows its own way to movo. */
function Scan({ onCode, onType }: { onCode: (code: string) => void; onType: () => void }) {
  const [may, ask] = useCameraPermissions(), [say, setSay] = useState<string>(), seen = useRef(false);
  const look = (text: string) => { if (seen.current) return; let code = '', at = ''; try { const link = read(text); code = tidy(link.tv ?? '', true); at = link.base; } catch { /* another picture */ }
    const other = session().homes.find((h) => h.base === at);
    if (other && code) { setSay(`This TV belongs to ${other.name ?? short(other.base)}. Go to that home first, under Account.`); return; }
    if (code.length === 6) { seen.current = true; onCode(code); } else setSay("This isn't the picture of a TV. It is on the page where the TV shows its code."); };
  if (!may) return <View style={{ height: 300 }} />;
  if (!may.granted) return (
    <>
      <View style={{ alignItems: 'center', gap: 8, paddingBottom: 24 }}><Icon name="camera" size={40} tone="label2" bold={1.7} /><T tone="label2" center>{may.canAskAgain ? 'The phone asks you about the camera first. movo uses it for the code and for nothing else, and keeps no picture.' : "The camera is off for movo. Turn it on in the phone's settings, or type the code instead."}</T></View>
      <View style={{ gap: 10 }}><Button main big wide onPress={() => void (may.canAskAgain ? ask() : Linking.openSettings())}>{may.canAskAgain ? 'Continue' : 'Open Settings'}</Button><Button big wide onPress={onType}>Type it instead</Button></View>
    </>
  );
  return (
    <>
      <View style={{ height: 300, borderRadius: 28, overflow: 'hidden', backgroundColor: '#0b0c0e', alignItems: 'center', justifyContent: 'center' }}>
        <CameraView style={{ position: 'absolute', inset: 0 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => look(data)} />
        <View pointerEvents="none" style={{ width: 200, height: 200, borderRadius: 32, borderWidth: 4, borderColor: '#fff' }} />
      </View>
      <T center accessibilityLiveRegion="polite" style={{ marginVertical: 14 }}>{say ?? 'Point the camera at the picture on the TV.'}</T>
      <Button big wide onPress={onType}>Type it instead</Button>
    </>
  );
}
