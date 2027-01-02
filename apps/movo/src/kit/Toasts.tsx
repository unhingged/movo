import { Platform } from 'react-native';
import { DEVICE } from '../api/device';
import { Pill } from './Pill';
import { Question } from './Question';

/** Where messages and questions appear. Once, in the root layout. */
export const Toasts = () => <><Pill />{Platform.OS === 'android' && !DEVICE.tv && <Question />}</>;
