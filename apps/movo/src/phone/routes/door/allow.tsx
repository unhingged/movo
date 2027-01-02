import { Camera } from 'expo-camera';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { StackActions } from 'expo-router/react-navigation';
import { Linking } from 'react-native';
import { Button } from '@/kit';
import { NOUN } from '@/lost/about';
import { Door, useDoor, type Kind } from '../../door/parts';

/** What the camera is for, before the device asks about it. off: somebody said no before, and only the settings can change that. */
export default function MayLook() {
  const { kind = 'sign', off } = useLocalSearchParams<{ kind?: Kind; off?: string }>(), { to, instead, router } = useDoor(), nav = useNavigation();
  const ask = async () => {
    if (!(await Camera.requestCameraPermissionsAsync()).granted) { instead('type', kind, { nocam: '1' }); return; }
    router.push({ pathname: '/camera', params: { kind } });
    // Under the open camera this page goes away: whoever closes the camera is back where they opened it
    setTimeout(() => nav.dispatch(StackActions.pop()), 900);
  };
  if (off) return <Door sign="camera" title="The camera is off for movo" text={`Turn it on in the ${NOUN}'s settings, or do it without the camera.`} foot={<Button main big wide onPress={() => void Linking.openSettings()}>Open Settings</Button>} more={<Button big wide onPress={() => to('type', kind)}>Type it instead</Button>} />;
  return <Door sign="camera" title="The camera reads the code" text={`The ${NOUN} asks you about the camera first. movo uses it for the code and for nothing else, and keeps no picture.`} foot={<Button main big wide onPress={() => void ask()}>Continue</Button>} />;
}
