import { useLocalSearchParams } from 'expo-router';
import { usePad } from '@/look';
import { EverybodyPage } from '@/phone/find/folk';
import { PadEverybody } from '@/phone/pad/title/folk';

/** Everybody who made a title and who is in it. */
export default function Cast() { const { id = '', name = '' } = useLocalSearchParams<{ id: string; name?: string }>(); return usePad() ? <PadEverybody id={id} name={name} /> : <EverybodyPage id={id} name={name} />; }
