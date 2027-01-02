import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { ScreenKind } from './types';

const tv = Platform.isTV, tablet = Device.deviceType === Device.DeviceType.TABLET;
const kind: ScreenKind = Platform.OS === 'ios' ? (tv ? 'appleTv' : tablet ? 'ipad' : 'iphone') : tv ? 'androidTv' : 'android';
/** How movo writes it on the page with the signed-in devices */
const words = { appleTv: 'Apple TV', androidTv: 'Android TV', iphone: 'iPhone', ipad: 'iPad', android: tablet ? 'Android' : 'Android; Mobile', browser: '' }[kind];

export const DEVICE = {
  kind, tv, tablet,
  /** "Living room", when somebody gave it a name. A phone only says its model */
  name: Device.deviceName ?? Device.modelName ?? words.split(';')[0]!,
  agent: `movo/${Constants.expoConfig?.version ?? '0'} (${words})`,
};
