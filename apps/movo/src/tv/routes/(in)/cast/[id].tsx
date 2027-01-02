import { useLocalSearchParams } from 'expo-router';
import { EverybodyPage } from '@/tv/folk';

/** Everybody who made a title and is in it. */
export default function Screen() { const { id = '', name = '' } = useLocalSearchParams<{ id: string; name?: string }>(); return <EverybodyPage key={id} id={id} name={name} />; }
