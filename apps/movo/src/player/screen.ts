import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { Couch } from '../../modules/couch';
import { levels } from '../../modules/levels';
import { DEVICE } from '../api/device';
import type { PlayScreen } from '../api/types';
import type { Refused } from './light';

/**
 * What this device plays by itself, so movo has the least work. It says less rather than more: what is missing here gets converted and still plays, what is
 * too much here stays black. Apple: AVPlayer reads MP4, MOV and HLS, never MKV. Android: Media3 reads MKV and WebM too, but whether a box decodes Dolby depends
 * on the box and on what hangs on its HDMI, and expo-video doesn't tell. See README, "Not known yet".
 */
export function thisScreen(no: Refused = 0): PlayScreen {
  const pretend = !Device.isDevice;
  // An iPhone always has HDR. An Apple TV has what hangs on it, and AVPlayer refuses an HDR film where the television shows none
  const hdr = !pretend && !no && (Couch?.hdr ?? levels?.hdr)?.() !== false;
  if (Platform.OS === 'ios') return {
    kind: DEVICE.kind, containers: ['mp4', 'mov', 'hls'], most: null, evens: true,
    video: [{ codec: 'h264', bits: 8, height: 2160 }, { codec: 'hevc', bits: pretend ? 8 : 10, height: 2160 }],
    hdr: hdr ? ['hdr10', 'dolbyVision', 'hlg'] : [],
    // Then it makes normal colours of the film by itself, when picture and sound come in one list. An older movo doesn't know the word and converts
    ...(!hdr && !pretend && no < 2 ? { calms: true } : {}),
    sound: [{ codec: 'aac', channels: 8 }, { codec: 'ac3', channels: 6 }, { codec: 'eac3', channels: 8 }, { codec: 'flac', channels: 8 }, { codec: 'mp3', channels: 2 }],
  };
  return {
    kind: DEVICE.kind, containers: ['mp4', 'mkv', 'webm', 'ts', 'hls'], most: null, evens: true,
    video: [{ codec: 'h264', bits: 8, height: DEVICE.tv ? 2160 : 1080 }, ...(pretend ? [] : [{ codec: 'hevc', bits: 10, height: 2160 }]), { codec: 'vp9', bits: 8, height: 1080 }],
    hdr: pretend || !DEVICE.tv ? [] : ['hdr10', 'hlg'],
    sound: [{ codec: 'aac', channels: 8 }, { codec: 'mp3', channels: 2 }, { codec: 'flac', channels: 8 }, { codec: 'opus', channels: 8 }],
  };
}
